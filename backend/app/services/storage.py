"""Blob storage for encrypted documents. Objects are opaque ciphertext addressed by a random key."""

import logging
import os
import re
import secrets
from functools import lru_cache
from pathlib import Path
from typing import Protocol

from app.core.config import settings

logger = logging.getLogger("app.storage")

_KEY_PATTERN = re.compile(r"^[a-f0-9]{32}$")


def new_storage_key() -> str:
    return secrets.token_hex(16)


def _validate_key(key: str) -> str:
    if not _KEY_PATTERN.fullmatch(key):
        raise ValueError("Invalid storage key")
    return key


class Storage(Protocol):
    def save(self, key: str, data: bytes) -> None: ...
    def load(self, key: str) -> bytes: ...
    def delete(self, key: str) -> None: ...


class LocalStorage:
    def __init__(self, root: Path):
        self.root = root
        self.root.mkdir(parents=True, exist_ok=True)

    def _path(self, key: str) -> Path:
        key = _validate_key(key)
        return self.root / key[:2] / key

    def save(self, key: str, data: bytes) -> None:
        path = self._path(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".tmp")
        tmp.write_bytes(data)
        if os.name == "posix":
            os.chmod(tmp, 0o600)
        tmp.replace(path)

    def load(self, key: str) -> bytes:
        try:
            return self._path(key).read_bytes()
        except FileNotFoundError as exc:
            raise FileNotFoundError(f"Stored object {key} is missing") from exc

    def delete(self, key: str) -> None:
        self._path(key).unlink(missing_ok=True)


class S3Storage:
    def __init__(self):
        import boto3  # optional dependency, installed via requirements-prod.txt

        self.bucket = settings.S3_BUCKET
        self.prefix = settings.S3_PREFIX
        self.client = boto3.client(
            "s3",
            region_name=settings.S3_REGION or None,
            endpoint_url=settings.S3_ENDPOINT_URL or None,
            aws_access_key_id=settings.S3_ACCESS_KEY_ID or None,
            aws_secret_access_key=settings.S3_SECRET_ACCESS_KEY or None,
        )
        # Objects are already Fernet-encrypted; SSE is defence in depth and can be disabled for S3-compatible
        # stores that reject the header.
        self.sse = {"ServerSideEncryption": settings.S3_SERVER_SIDE_ENCRYPTION} if settings.S3_SERVER_SIDE_ENCRYPTION else {}

    def _key(self, key: str) -> str:
        return f"{self.prefix}{_validate_key(key)}"

    def save(self, key: str, data: bytes) -> None:
        self.client.put_object(
            Bucket=self.bucket,
            Key=self._key(key),
            Body=data,
            ContentType="application/octet-stream",
            **self.sse,
        )

    def load(self, key: str) -> bytes:
        try:
            return self.client.get_object(Bucket=self.bucket, Key=self._key(key))["Body"].read()
        except self.client.exceptions.NoSuchKey as exc:
            raise FileNotFoundError(f"Stored object {key} is missing") from exc

    def delete(self, key: str) -> None:
        self.client.delete_object(Bucket=self.bucket, Key=self._key(key))


@lru_cache
def get_storage() -> Storage:
    if settings.STORAGE_BACKEND == "s3":
        logger.info("Using S3 document storage (bucket %s)", settings.S3_BUCKET)
        return S3Storage()
    logger.info("Using local document storage at %s", settings.storage_path)
    return LocalStorage(settings.storage_path)
