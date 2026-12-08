from datetime import datetime

from pydantic import BaseModel, Field

from app.models.enums import DocumentAction, DocumentType
from app.schemas.common import ORMModel


class DocumentOut(ORMModel):
    id: int
    user_id: int
    doc_type: DocumentType
    label: str | None
    document_number_masked: str | None
    original_filename: str
    content_type: str
    size_bytes: int
    is_verified: bool
    verified_at: datetime | None
    verified_by_name: str | None
    uploaded_by_name: str | None
    created_at: datetime


class DocumentVerifyRequest(BaseModel):
    verified: bool = True


class DocumentAccessLogOut(ORMModel):
    id: int
    document_id: int | None
    action: DocumentAction
    actor_name: str
    description: str | None
    ip_address: str | None
    created_at: datetime


class DocumentUploadFields(BaseModel):
    doc_type: DocumentType
    label: str | None = Field(default=None, max_length=100)
    document_number: str | None = Field(default=None, max_length=50)
