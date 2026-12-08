from enum import Enum


class UserRole(str, Enum):
    ADMIN = "admin"
    MANAGER = "manager"
    TENANT = "tenant"


class RoomType(str, Enum):
    SINGLE = "single"
    DOUBLE = "double"
    TRIPLE = "triple"
    QUAD = "quad"
    DORMITORY = "dormitory"

    @classmethod
    def for_capacity(cls, capacity: int) -> "RoomType":
        return {1: cls.SINGLE, 2: cls.DOUBLE, 3: cls.TRIPLE, 4: cls.QUAD}.get(capacity, cls.DORMITORY)


class BedStatus(str, Enum):
    AVAILABLE = "available"
    OCCUPIED = "occupied"
    MAINTENANCE = "maintenance"


class Gender(str, Enum):
    MALE = "male"
    FEMALE = "female"
    OTHER = "other"


class TenantStatus(str, Enum):
    ACTIVE = "active"
    NOTICE_PERIOD = "notice_period"
    VACATED = "vacated"


class VehicleType(str, Enum):
    BICYCLE = "bicycle"
    TWO_WHEELER = "two_wheeler"
    FOUR_WHEELER = "four_wheeler"


class InvoiceStatus(str, Enum):
    PENDING = "pending"
    PARTIALLY_PAID = "partially_paid"
    PAID = "paid"
    OVERDUE = "overdue"
    CANCELLED = "cancelled"


class PaymentMethod(str, Enum):
    CASH = "cash"
    UPI = "upi"
    CARD = "card"
    BANK_TRANSFER = "bank_transfer"
    CHEQUE = "cheque"


class ComplaintCategory(str, Enum):
    ELECTRICAL = "electrical"
    PLUMBING = "plumbing"
    CLEANING = "cleaning"
    INTERNET = "internet"
    FOOD = "food"
    FURNITURE = "furniture"
    SECURITY = "security"
    OTHER = "other"


class ComplaintPriority(str, Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    URGENT = "urgent"


class ComplaintStatus(str, Enum):
    OPEN = "open"
    IN_PROGRESS = "in_progress"
    RESOLVED = "resolved"
    CLOSED = "closed"
    REJECTED = "rejected"


class NoticeCategory(str, Enum):
    GENERAL = "general"
    MAINTENANCE = "maintenance"
    PAYMENT = "payment"
    EVENT = "event"
    EMERGENCY = "emergency"


class NoticePriority(str, Enum):
    NORMAL = "normal"
    IMPORTANT = "important"
    URGENT = "urgent"


class ApplicationStatus(str, Enum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"


class DocumentType(str, Enum):
    AADHAAR = "aadhaar"
    PAN = "pan"
    PASSPORT = "passport"
    DRIVING_LICENSE = "driving_license"
    VOTER_ID = "voter_id"
    OTHER = "other"


DOCUMENT_TYPE_LABELS = {
    DocumentType.AADHAAR: "Aadhaar",
    DocumentType.PAN: "PAN",
    DocumentType.PASSPORT: "Passport",
    DocumentType.DRIVING_LICENSE: "Driving License",
    DocumentType.VOTER_ID: "Voter ID",
    DocumentType.OTHER: "Other",
}


class DocumentAction(str, Enum):
    UPLOAD = "upload"
    VIEW = "view"
    VERIFY = "verify"
    UNVERIFY = "unverify"
    DELETE = "delete"
    PURGE = "purge"
