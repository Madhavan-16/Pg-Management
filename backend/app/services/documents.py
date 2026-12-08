import hashlib
import io
import logging
import re
from dataclasses import dataclass
from datetime import date, timedelta

from fastapi import Request, UploadFile
from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core import crypto
from app.core.config import settings
from app.core.exceptions import BusinessRuleError
from app.db.base import utcnow
from app.models import Document, DocumentAccessLog, Tenant, User
from app.models.enums import DocumentAction, DocumentType, TenantStatus
from app.services.storage import get_storage, new_storage_key

logger = logging.getLogger("app.documents")

MAX_IMAGE_PIXELS = 40_000_000
MAX_IMAGE_SIDE = 2400
JPEG_QUALITY = 85
# PDF features that can execute code or smuggle payloads.
_PDF_ACTIVE_CONTENT = re.compile(rb"/(JavaScript|JS|Launch|EmbeddedFile|RichMedia|XFA|OpenAction)\b")
_FILENAME_SAFE = re.compile(r"[^A-Za-z0-9._ -]+")


@dataclass
class AuditContext:
    actor: User | None
    ip_address: str | None = None
    user_agent: str | None = None

    @classmethod
    def from_request(cls, request: Request, actor: User | None) -> "AuditContext":
        return cls(
            actor=actor,
            ip_address=request.client.host if request.client else None,
            user_agent=(request.headers.get("user-agent") or "")[:255] or None,
        )


@dataclass
class ProcessedFile:
    data: bytes
    content_type: str
    extension: str


def _sniff(data: bytes) -> str | None:
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    if data.startswith(b"%PDF-"):
        return "application/pdf"
    return None


def _sanitize_image(data: bytes) -> ProcessedFile:
    """Re-encode the image: drops EXIF/GPS metadata and anything hidden after the pixel data."""
    try:
        with Image.open(io.BytesIO(data)) as probe:
            if probe.width * probe.height > MAX_IMAGE_PIXELS:
                raise BusinessRuleError("Image resolution is too large")
            probe.verify()
        with Image.open(io.BytesIO(data)) as image:
            image = ImageOps.exif_transpose(image)
            if image.mode in ("RGBA", "LA", "P"):
                image = image.convert("RGBA")
                background = Image.new("RGB", image.size, (255, 255, 255))
                background.paste(image, mask=image.split()[-1])
                image = background
            elif image.mode != "RGB":
                image = image.convert("RGB")
            image.thumbnail((MAX_IMAGE_SIDE, MAX_IMAGE_SIDE))
            output = io.BytesIO()
            image.save(output, format="JPEG", quality=JPEG_QUALITY, optimize=True)
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise BusinessRuleError("The image file is corrupted or unsupported") from exc
    return ProcessedFile(output.getvalue(), "image/jpeg", "jpg")


def _validate_pdf(data: bytes) -> ProcessedFile:
    if b"%%EOF" not in data[-2048:]:
        raise BusinessRuleError("The PDF file is incomplete or corrupted")
    if _PDF_ACTIVE_CONTENT.search(data):
        raise BusinessRuleError("PDFs with scripts, attachments or interactive forms are not accepted")
    return ProcessedFile(data, "application/pdf", "pdf")


def process_upload(data: bytes) -> ProcessedFile:
    if not data:
        raise BusinessRuleError("The uploaded file is empty")
    if len(data) > settings.max_upload_bytes:
        raise BusinessRuleError(f"Files must be {settings.MAX_UPLOAD_MB} MB or smaller")
    kind = _sniff(data)
    if kind is None:
        raise BusinessRuleError("Only JPEG, PNG, WEBP images or PDF files are accepted")
    return _validate_pdf(data) if kind == "application/pdf" else _sanitize_image(data)


def read_upload(file: UploadFile) -> bytes:
    data = file.file.read(settings.max_upload_bytes + 1)
    if len(data) > settings.max_upload_bytes:
        raise BusinessRuleError(f"{file.filename or 'File'} is larger than {settings.MAX_UPLOAD_MB} MB")
    return data


def _safe_filename(name: str | None, extension: str) -> str:
    stem = (name or "document").rsplit(".", 1)[0]
    stem = _FILENAME_SAFE.sub("", stem).strip()[:80] or "document"
    return f"{stem}.{extension}"


def log_access(db: Session, ctx: AuditContext, action: DocumentAction, *, document: Document | None = None,
               owner_user_id: int | None = None, description: str | None = None) -> None:
    db.add(
        DocumentAccessLog(
            document_id=document.id if document else None,
            owner_user_id=document.user_id if document else owner_user_id,
            actor_user_id=ctx.actor.id if ctx.actor else None,
            action=action,
            description=description,
            ip_address=ctx.ip_address,
            user_agent=ctx.user_agent,
        )
    )


def store_document(
    db: Session,
    ctx: AuditContext,
    *,
    owner: User,
    data: bytes,
    filename: str | None,
    doc_type: DocumentType,
    label: str | None = None,
    document_number: str | None = None,
) -> Document:
    existing = db.scalar(select(func.count(Document.id)).where(Document.user_id == owner.id)) or 0
    if existing >= settings.MAX_DOCUMENTS_PER_USER:
        raise BusinessRuleError(f"A maximum of {settings.MAX_DOCUMENTS_PER_USER} documents can be stored per person")

    processed = process_upload(data)
    ciphertext, wrapped_key = crypto.encrypt_file(processed.data)
    key = new_storage_key()
    get_storage().save(key, ciphertext)

    document = Document(
        owner=owner,
        doc_type=doc_type,
        label=(label or "").strip()[:100] or None,
        document_number=(document_number or "").strip() or None,
        original_filename=_safe_filename(filename, processed.extension),
        content_type=processed.content_type,
        size_bytes=len(processed.data),
        sha256=hashlib.sha256(processed.data).hexdigest(),
        storage_key=key,
        wrapped_key=wrapped_key,
        uploaded_by=ctx.actor,
    )
    db.add(document)
    db.flush()
    log_access(db, ctx, DocumentAction.UPLOAD, document=document, description=document.original_filename)
    return document


def read_document(db: Session, ctx: AuditContext, document: Document) -> bytes:
    data = crypto.decrypt_file(get_storage().load(document.storage_key), document.wrapped_key)
    if hashlib.sha256(data).hexdigest() != document.sha256:
        logger.error("Integrity check failed for document %s", document.id)
        raise BusinessRuleError("Document integrity check failed", status_code=500, code="integrity_error")
    log_access(db, ctx, DocumentAction.VIEW, document=document)
    return data


def set_verified(db: Session, ctx: AuditContext, document: Document, verified: bool) -> Document:
    document.verified_at = None
    document.verified_by = None
    if verified:
        document.verified_at = utcnow()
        document.verified_by = ctx.actor
    log_access(db, ctx, DocumentAction.VERIFY if verified else DocumentAction.UNVERIFY, document=document)
    return document


def delete_document(db: Session, ctx: AuditContext, document: Document, *, action=DocumentAction.DELETE,
                    description: str | None = None) -> None:
    try:
        get_storage().delete(document.storage_key)
    except Exception:  # noqa: BLE001 - the DB row must still go; an orphan blob is unreadable ciphertext
        logger.exception("Could not delete stored object for document %s", document.id)
    log_access(db, ctx, action, document=document, description=description or document.original_filename)
    db.flush()
    db.delete(document)


def purge_user_documents(db: Session, ctx: AuditContext, user_id: int, reason: str) -> int:
    documents = db.scalars(select(Document).where(Document.user_id == user_id)).all()
    for document in documents:
        delete_document(db, ctx, document, action=DocumentAction.PURGE, description=reason)
    return len(documents)


def purge_expired_documents(db: Session) -> int:
    """Delete documents of tenants who vacated more than DOCUMENT_RETENTION_DAYS ago."""
    if settings.DOCUMENT_RETENTION_DAYS <= 0:
        return 0
    cutoff = date.today() - timedelta(days=settings.DOCUMENT_RETENTION_DAYS)
    user_ids = db.scalars(
        select(Tenant.user_id)
        .where(Tenant.status == TenantStatus.VACATED, Tenant.check_out_date <= cutoff)
        .where(Tenant.user_id.in_(select(Document.user_id)))
    ).all()
    ctx = AuditContext(actor=None)
    total = 0
    for user_id in user_ids:
        total += purge_user_documents(
            db, ctx, user_id, f"Retention period of {settings.DOCUMENT_RETENTION_DAYS} days after check-out ended"
        )
    if total:
        logger.info("Purged %d expired documents for %d vacated tenants", total, len(user_ids))
    return total
