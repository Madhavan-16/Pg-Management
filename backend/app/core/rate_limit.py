"""Per-client sliding-window rate limiting for unauthenticated endpoints.

State is kept in process memory, so limits apply per worker. That is enough to slow down password
guessing and sign-up spam; put a shared limiter (e.g. at the proxy) in front for stricter guarantees.
"""

import threading
import time
from collections import defaultdict, deque

from fastapi import Request, status

from app.core.exceptions import AppException


class RateLimitExceeded(AppException):
    status_code = status.HTTP_429_TOO_MANY_REQUESTS
    code = "rate_limited"


class RateLimiter:
    def __init__(self, name: str, limit: int, window_seconds: int):
        self.name = name
        self.limit = limit
        self.window = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def __call__(self, request: Request) -> None:
        limit = self.limit() if callable(self.limit) else self.limit
        if limit <= 0:
            return
        client = request.client.host if request.client else "unknown"
        now = time.monotonic()
        with self._lock:
            hits = self._hits[client]
            while hits and now - hits[0] > self.window:
                hits.popleft()
            if len(hits) >= limit:
                retry = int(self.window - (now - hits[0])) + 1
                raise RateLimitExceeded(f"Too many attempts. Please try again in {retry} seconds.")
            hits.append(now)
            if len(self._hits) > 10_000:
                self._hits = defaultdict(deque, {k: v for k, v in self._hits.items() if v})

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()
