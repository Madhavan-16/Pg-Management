from typing import Annotated
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, Form, Request, Response, UploadFile, status
from sqlalchemy import select

from app.api.deps import CurrentTenant, CurrentUser, DbSession, ensure_branch_access, require_permissions
from app.core.exceptions import NotFoundError, PermissionDeniedError
from app.core.permissions import Permission, has_permissions
from app.models import Document, DocumentAccessLog, Tenant, User
from app.models.enums import UserRole
from app.schemas.common import Message
from app.schemas.documents import DocumentAccessLogOut, DocumentOut, DocumentUploadFields, DocumentVerifyRequest
from app.services import documents as document_service
from app.services.common import get_or_404
from app.services.documents import AuditContext

router = APIRouter(tags=["Identity Documents"])
StaffReader = Annotated[User, Depends(require_permissions(Permission.DOCUMENT_READ))]
StaffWriter = Annotated[User, Depends(require_permissions(Permission.DOCUMENT_WRITE))]


def _owner_branch_id(owner: User) -> int | None:
    if owner.tenant_profile is not None:
        return owner.tenant_profile.branch_id
    if owner.application is not None:
        return owner.application.branch_id
    return None


def _authorize(user: User, document: Document, *, write: bool = False) -> None:
    if user.role == UserRole.TENANT:
        if document.user_id != user.id:
            raise NotFoundError("Document not found")
        if write and document.is_verified:
            raise PermissionDeniedError("Verified documents can only be changed by the PG management")
        return
    needed = Permission.DOCUMENT_WRITE if write else Permission.DOCUMENT_READ
    if not has_permissions(user.role, needed):
        raise PermissionDeniedError("You do not have permission to access identity documents")
    branch_id = _owner_branch_id(document.owner)
    if branch_id is None:
        if user.role != UserRole.ADMIN:
            raise PermissionDeniedError("You do not have access to this document")
        return
    ensure_branch_access(user, branch_id)


def _load(db, document_id: int, user: User, *, write: bool = False) -> Document:
    document = db.get(Document, document_id)
    if document is None:
        raise NotFoundError("Document not found")
    _authorize(user, document, write=write)
    return document


def _list_for_user(db, user_id: int) -> list[Document]:
    return list(db.scalars(select(Document).where(Document.user_id == user_id).order_by(Document.created_at)).all())


def _upload(db, request: Request, actor: User, owner: User, fields: DocumentUploadFields, file: UploadFile) -> Document:
    data = document_service.read_upload(file)
    document = document_service.store_document(
        db,
        AuditContext.from_request(request, actor),
        owner=owner,
        data=data,
        filename=file.filename,
        doc_type=fields.doc_type,
        label=fields.label,
        document_number=fields.document_number,
    )
    db.commit()
    db.refresh(document)
    return document


def _tenant_for_staff(db, tenant_id: int, user: User) -> Tenant:
    tenant = get_or_404(db, Tenant, tenant_id)
    ensure_branch_access(user, tenant.branch_id)
    return tenant


@router.get("/tenants/{tenant_id}/documents", response_model=list[DocumentOut])
def list_tenant_documents(tenant_id: int, db: DbSession, user: StaffReader):
    tenant = _tenant_for_staff(db, tenant_id, user)
    return _list_for_user(db, tenant.user_id)


@router.post(
    "/tenants/{tenant_id}/documents",
    response_model=DocumentOut,
    status_code=status.HTTP_201_CREATED,
    summary="Upload an identity document for a tenant (JPEG/PNG/WEBP/PDF)",
)
def upload_tenant_document(
    tenant_id: int,
    request: Request,
    fields: Annotated[DocumentUploadFields, Form()],
    file: Annotated[UploadFile, File()],
    db: DbSession,
    user: StaffWriter,
):
    tenant = _tenant_for_staff(db, tenant_id, user)
    return _upload(db, request, user, tenant.user, fields, file)


@router.get("/me/documents", response_model=list[DocumentOut], tags=["Tenant Self-Service"])
def my_documents(tenant: CurrentTenant, db: DbSession):
    return _list_for_user(db, tenant.user_id)


@router.post(
    "/me/documents",
    response_model=DocumentOut,
    status_code=status.HTTP_201_CREATED,
    tags=["Tenant Self-Service"],
)
def upload_my_document(
    request: Request,
    fields: Annotated[DocumentUploadFields, Form()],
    file: Annotated[UploadFile, File()],
    tenant: CurrentTenant,
    db: DbSession,
):
    return _upload(db, request, tenant.user, tenant.user, fields, file)


@router.get("/documents/{document_id}", response_model=DocumentOut)
def get_document(document_id: int, db: DbSession, user: CurrentUser):
    return _load(db, document_id, user)


@router.get(
    "/documents/{document_id}/file",
    summary="Download the decrypted document (every access is audited)",
    response_class=Response,
    responses={200: {"content": {"image/jpeg": {}, "application/pdf": {}}}},
)
def download_document(document_id: int, request: Request, db: DbSession, user: CurrentUser):
    document = _load(db, document_id, user)
    data = document_service.read_document(db, AuditContext.from_request(request, user), document)
    db.commit()
    return Response(
        content=data,
        media_type=document.content_type,
        headers={
            "Content-Disposition": f"inline; filename*=UTF-8''{quote(document.original_filename)}",
            "Cache-Control": "no-store, private, max-age=0",
            "Pragma": "no-cache",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'",
        },
    )


@router.patch("/documents/{document_id}/verify", response_model=DocumentOut)
def verify_document(
    document_id: int, data: DocumentVerifyRequest, request: Request, db: DbSession, user: StaffWriter
):
    document = _load(db, document_id, user, write=True)
    document_service.set_verified(db, AuditContext.from_request(request, user), document, data.verified)
    db.commit()
    db.refresh(document)
    return document


@router.delete("/documents/{document_id}", response_model=Message)
def delete_document(document_id: int, request: Request, db: DbSession, user: CurrentUser):
    document = _load(db, document_id, user, write=True)
    document_service.delete_document(db, AuditContext.from_request(request, user), document)
    db.commit()
    return Message(message="Document deleted")


@router.get("/documents/{document_id}/access-log", response_model=list[DocumentAccessLogOut])
def document_access_log(document_id: int, db: DbSession, user: StaffReader):
    document = _load(db, document_id, user)
    return db.scalars(
        select(DocumentAccessLog)
        .where(DocumentAccessLog.document_id == document.id)
        .order_by(DocumentAccessLog.created_at.desc())
        .limit(200)
    ).all()
