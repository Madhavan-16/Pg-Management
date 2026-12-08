import logging
from collections.abc import Iterable

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import Notification, Tenant, User
from app.models.enums import TenantStatus

logger = logging.getLogger("app.notifications")

PushMessage = dict


def notify_users(
    db: Session,
    users: Iterable[User],
    title: str,
    body: str,
    type_: str = "general",
    data: dict | None = None,
) -> list[PushMessage]:
    """Persist in-app notifications and return Expo push messages to send after commit."""
    messages: list[PushMessage] = []
    for user in users:
        db.add(Notification(user_id=user.id, title=title, body=body, type=type_, data=data))
        if user.push_token and user.push_token.startswith(("ExponentPushToken", "ExpoPushToken")):
            messages.append(
                {
                    "to": user.push_token,
                    "title": title,
                    "body": body,
                    "sound": "default",
                    "data": {"type": type_, **(data or {})},
                }
            )
    return messages


def branch_tenant_users(db: Session, branch_id: int | None) -> list[User]:
    stmt = (
        select(User)
        .join(Tenant, Tenant.user_id == User.id)
        .where(Tenant.status != TenantStatus.VACATED, User.is_active.is_(True))
    )
    if branch_id is not None:
        stmt = stmt.where(Tenant.branch_id == branch_id)
    return list(db.scalars(stmt).all())


def send_push_notifications(messages: list[PushMessage]) -> None:
    """Deliver push messages through the Expo push service. Runs as a background task."""
    if not messages or not settings.PUSH_NOTIFICATIONS_ENABLED:
        return
    try:
        with httpx.Client(timeout=10) as client:
            for start in range(0, len(messages), 100):
                chunk = messages[start : start + 100]
                response = client.post(
                    settings.EXPO_PUSH_URL,
                    json=chunk,
                    headers={"Accept": "application/json", "Content-Type": "application/json"},
                )
                if response.status_code >= 400:
                    logger.warning("Expo push failed (%s): %s", response.status_code, response.text[:500])
                else:
                    logger.info("Sent %d push notifications", len(chunk))
    except httpx.HTTPError as exc:
        logger.warning("Could not deliver push notifications: %s", exc)
