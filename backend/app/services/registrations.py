import logging

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.exceptions import BusinessRuleError, ConflictError, NotFoundError
from app.core.security import hash_password
from app.db.base import utcnow
from app.models import Branch, TenantApplication, User
from app.models.enums import DOCUMENT_TYPE_LABELS, ApplicationStatus, UserRole
from app.schemas.registration import ApplicationApprove, SignupRequest
from app.services import documents as document_service
from app.services.documents import AuditContext
from app.services.notifications import PushMessage, notify_users
from app.services.tenants import create_tenant_profile

logger = logging.getLogger("app.registrations")

APPLICATION_FIELDS = (
    "gender",
    "date_of_birth",
    "occupation",
    "organization",
    "permanent_address",
    "emergency_contact_name",
    "emergency_contact_phone",
    "preferred_check_in_date",
    "message",
)


def username_taken(db: Session, username: str, exclude_user_id: int | None = None) -> bool:
    stmt = select(User.id).where(User.username == username)
    if exclude_user_id:
        stmt = stmt.where(User.id != exclude_user_id)
    return db.scalar(stmt) is not None


def _find_reusable_user(db: Session, data: SignupRequest) -> User | None:
    """Return the applicant's previous rejected account so they can re-apply; raise on real conflicts."""
    conflicts = db.scalars(
        select(User).where(
            or_(User.email == data.email.lower(), User.phone == data.phone, User.username == data.username)
        )
    ).all()
    if not conflicts:
        return None
    if len(conflicts) == 1:
        user = conflicts[0]
        application = user.application
        if application and application.status == ApplicationStatus.PENDING:
            raise ConflictError("An application with these details is already awaiting approval")
        if application and application.status == ApplicationStatus.REJECTED and not user.is_active:
            return user
    taken = []
    for user in conflicts:
        if user.email == data.email.lower():
            taken.append("email")
        if user.phone == data.phone:
            taken.append("phone number")
        if user.username == data.username:
            taken.append("username")
    raise ConflictError(f"This {' and '.join(dict.fromkeys(taken))} is already registered")


def submit_application(
    db: Session, data: SignupRequest, files: list[tuple[str | None, bytes]], ctx: AuditContext
) -> tuple[TenantApplication, list[PushMessage]]:
    branch = db.get(Branch, data.branch_id)
    if branch is None or not branch.is_active:
        raise NotFoundError("Selected branch is not accepting applications")
    if not files:
        raise BusinessRuleError("Upload at least one photo or scan of your ID proof")
    if len(files) > 4:
        raise BusinessRuleError("Upload at most 4 files")
    # Validate every file before writing anything so a bad second file doesn't leave a half-saved application.
    for _, content in files:
        document_service.process_upload(content)

    user = _find_reusable_user(db, data)
    if user is None:
        user = User(role=UserRole.TENANT)
        db.add(user)
    else:
        document_service.purge_user_documents(db, AuditContext(actor=None), user.id, "Replaced by a new application")
    user.email = data.email.lower()
    user.phone = data.phone
    user.username = data.username
    user.full_name = data.full_name.strip()
    user.hashed_password = hash_password(data.password)
    user.role = UserRole.TENANT
    user.is_active = False

    application = user.application or TenantApplication(user=user)
    application.branch_id = branch.id
    application.status = ApplicationStatus.PENDING
    application.id_proof_type = DOCUMENT_TYPE_LABELS[data.id_proof_type]
    application.id_proof_number = data.id_proof_number.strip()
    application.consent_at = utcnow()
    application.reviewed_by = None
    application.reviewed_at = None
    application.review_notes = None
    for field in APPLICATION_FIELDS:
        setattr(application, field, getattr(data, field))
    db.add(application)
    db.flush()

    ctx.actor = user
    for index, (filename, content) in enumerate(files, start=1):
        document_service.store_document(
            db,
            ctx,
            owner=user,
            data=content,
            filename=filename,
            doc_type=data.id_proof_type,
            label=f"Page {index}" if len(files) > 1 else None,
            document_number=data.id_proof_number,
        )

    reviewers = db.scalars(
        select(User).where(
            User.is_active.is_(True),
            or_(User.role == UserRole.ADMIN, (User.role == UserRole.MANAGER) & (User.branch_id == branch.id)),
        )
    ).all()
    messages = notify_users(
        db,
        reviewers,
        "New tenant application",
        f"{user.full_name} applied to {branch.name} and is awaiting approval.",
        "application",
        {"application_id": application.id},
    )
    logger.info("New tenant application %s for branch %s", application.id, branch.id)
    return application, messages


def _ensure_pending(application: TenantApplication) -> None:
    if application.status != ApplicationStatus.PENDING:
        raise BusinessRuleError(f"This application has already been {application.status.value}")


def approve_application(
    db: Session, application: TenantApplication, data: ApplicationApprove, reviewer: User
) -> tuple[TenantApplication, list[PushMessage]]:
    _ensure_pending(application)
    user = application.user
    if user.tenant_profile is not None:
        raise ConflictError("This applicant already has a tenant profile")

    branch_id = data.branch_id or application.branch_id
    profile = {
        field: getattr(application, field)
        for field in (
            "gender",
            "date_of_birth",
            "occupation",
            "organization",
            "id_proof_type",
            "id_proof_number",
            "permanent_address",
            "emergency_contact_name",
            "emergency_contact_phone",
        )
    }
    tenant = create_tenant_profile(
        db,
        user,
        branch_id=branch_id,
        check_in_date=data.check_in_date,
        bed_id=data.bed_id,
        monthly_rent=data.monthly_rent,
        security_deposit=data.security_deposit,
        notes=data.notes,
        **profile,
    )
    db.flush()
    user.is_active = True
    application.status = ApplicationStatus.APPROVED
    application.branch_id = branch_id
    application.tenant = tenant
    application.reviewed_by = reviewer
    application.reviewed_at = utcnow()
    application.review_notes = data.notes

    messages = notify_users(
        db,
        [user],
        "Welcome! Your registration is approved",
        f"You can now sign in with your username {user.username}.",
        "application",
        {"tenant_id": tenant.id},
    )
    return application, messages


def reject_application(
    db: Session, application: TenantApplication, reason: str, reviewer: User, ctx: AuditContext
) -> TenantApplication:
    _ensure_pending(application)
    application.status = ApplicationStatus.REJECTED
    application.reviewed_by = reviewer
    application.reviewed_at = utcnow()
    application.review_notes = reason.strip()
    # Data minimisation: identity documents of rejected applicants are not retained.
    document_service.purge_user_documents(db, ctx, application.user_id, "Application rejected")
    application.id_proof_number = None
    return application
