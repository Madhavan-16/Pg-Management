import logging
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, Query, Request, UploadFile, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import or_, select

from app.api.deps import CurrentUser, DbSession
from app.core.config import settings
from app.core.exceptions import AuthenticationError, BusinessRuleError, PermissionDeniedError
from app.core.rate_limit import RateLimiter
from app.core.security import (
    REFRESH_TOKEN,
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_password,
)
from app.db.base import utcnow
from app.models import Branch, User
from app.models.enums import ApplicationStatus
from app.schemas.auth import (
    ChangePasswordRequest,
    LoginRequest,
    PushTokenRequest,
    RefreshRequest,
    TokenResponse,
    UserOut,
)
from app.schemas.common import Message
from app.schemas.registration import (
    PublicBranch,
    SignupRequest,
    SignupResponse,
    UsernameAvailability,
    normalize_username,
)
from app.services import documents as document_service
from app.services import registrations as registration_service
from app.services.documents import AuditContext
from app.services.notifications import send_push_notifications

router = APIRouter(prefix="/auth", tags=["Authentication"])
logger = logging.getLogger("app.auth")


login_limiter = RateLimiter("login", lambda: settings.AUTH_RATE_LIMIT_PER_MINUTE, 60)
signup_limiter = RateLimiter("signup", lambda: settings.SIGNUP_RATE_LIMIT_PER_HOUR, 3600)


def _authenticate(db, username: str, password: str) -> User:
    identifier = username.strip()
    if "@" in identifier:
        condition = User.email == identifier.lower()
    else:
        condition = or_(User.username == identifier.lower(), User.phone == identifier.replace(" ", ""))
    user = db.scalar(select(User).where(condition))
    if user is None or not verify_password(password, user.hashed_password):
        logger.info("Failed login attempt for %s", identifier)
        raise AuthenticationError("Incorrect username/phone or password")
    if not user.is_active:
        application = user.application
        if application and application.status == ApplicationStatus.PENDING:
            raise AuthenticationError(
                "Your registration is awaiting approval from the PG management. "
                "You will be able to sign in once it is approved.",
                code="approval_pending",
            )
        if application and application.status == ApplicationStatus.REJECTED:
            reason = f" Reason: {application.review_notes}." if application.review_notes else ""
            raise AuthenticationError(
                f"Your registration was not approved.{reason} You can sign up again with updated details.",
                code="registration_rejected",
            )
        raise AuthenticationError("This account has been deactivated")
    user.last_login_at = utcnow()
    db.commit()
    return user


def _token_response(user: User) -> TokenResponse:
    return TokenResponse(
        access_token=create_access_token(user.id, user.role.value),
        refresh_token=create_refresh_token(user.id),
        user=UserOut.model_validate(user),
    )


@router.post(
    "/login",
    response_model=TokenResponse,
    summary="Login with username, email or phone and password",
    dependencies=[Depends(login_limiter)],
)
def login(data: LoginRequest, db: DbSession):
    return _token_response(_authenticate(db, data.username, data.password))


@router.post(
    "/token",
    response_model=TokenResponse,
    summary="OAuth2 password flow (used by Swagger UI)",
    dependencies=[Depends(login_limiter)],
)
def login_form(form: Annotated[OAuth2PasswordRequestForm, Depends()], db: DbSession):
    return _token_response(_authenticate(db, form.username, form.password))


def _require_signup_enabled() -> None:
    if not settings.SIGNUP_ENABLED:
        raise PermissionDeniedError("Self registration is currently disabled. Please contact the PG office.")


@router.get(
    "/signup/branches",
    response_model=list[PublicBranch],
    summary="Branches open for self registration",
    dependencies=[Depends(_require_signup_enabled)],
)
def signup_branches(db: DbSession):
    return db.scalars(select(Branch).where(Branch.is_active.is_(True)).order_by(Branch.name)).all()


@router.get(
    "/signup/username-available",
    response_model=UsernameAvailability,
    dependencies=[Depends(_require_signup_enabled), Depends(login_limiter)],
)
def username_available(username: Annotated[str, Query(min_length=1, max_length=50)], db: DbSession):
    try:
        normalized = normalize_username(username)
    except ValueError as exc:
        return UsernameAvailability(username=username, available=False, reason=str(exc))
    if registration_service.username_taken(db, normalized):
        return UsernameAvailability(username=normalized, available=False, reason="This username is already taken")
    return UsernameAvailability(username=normalized, available=True)


@router.post(
    "/signup",
    response_model=SignupResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register as a tenant (requires staff approval)",
    dependencies=[Depends(_require_signup_enabled), Depends(signup_limiter)],
)
def signup(
    request: Request,
    background_tasks: BackgroundTasks,
    data: Annotated[SignupRequest, Form()],
    documents: Annotated[list[UploadFile], File(description="1-4 photos or scans of the ID proof")],
    db: DbSession,
):
    files = [(upload.filename, document_service.read_upload(upload)) for upload in documents]
    ctx = AuditContext.from_request(request, None)
    application, messages = registration_service.submit_application(db, data, files, ctx)
    db.commit()
    background_tasks.add_task(send_push_notifications, messages)
    return SignupResponse(
        application_id=application.id,
        status=application.status,
        message="Registration submitted. You can sign in once the PG management approves your application.",
    )


@router.post("/refresh", response_model=TokenResponse)
def refresh(data: RefreshRequest, db: DbSession):
    payload = decode_token(data.refresh_token, REFRESH_TOKEN)
    user = db.get(User, int(payload["sub"]))
    if user is None or not user.is_active:
        raise AuthenticationError("User not found or inactive")
    return _token_response(user)


@router.get("/me", response_model=UserOut)
def me(user: CurrentUser):
    return user


@router.post("/change-password", response_model=Message)
def change_password(data: ChangePasswordRequest, user: CurrentUser, db: DbSession):
    if not verify_password(data.current_password, user.hashed_password):
        raise BusinessRuleError("Current password is incorrect")
    if data.current_password == data.new_password:
        raise BusinessRuleError("New password must differ from the current password")
    user.hashed_password = hash_password(data.new_password)
    db.commit()
    return Message(message="Password updated successfully")


@router.post("/push-token", response_model=Message, summary="Register an Expo push token for this device")
def register_push_token(data: PushTokenRequest, user: CurrentUser, db: DbSession):
    # A device token belongs to one account at a time.
    for other in db.scalars(select(User).where(User.push_token == data.token, User.id != user.id)):
        other.push_token = None
    user.push_token = data.token
    db.commit()
    return Message(message="Push token registered")


@router.delete("/push-token", response_model=Message)
def remove_push_token(user: CurrentUser, db: DbSession):
    user.push_token = None
    db.commit()
    return Message(message="Push token removed")
