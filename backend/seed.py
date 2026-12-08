"""Populate the database with demo data.

Usage:  python seed.py            (requires `alembic upgrade head` first)
"""

import io
import logging
import random
from datetime import date

from sqlalchemy import select

from app.core.config import settings
from app.core.security import hash_password
from app.db.session import SessionLocal
from app.main import bootstrap_admin
from app.models import Branch, Complaint, Notice, Room, TenantApplication, User, Vehicle
from app.models.enums import (
    ComplaintCategory,
    ComplaintPriority,
    ComplaintStatus,
    NoticeCategory,
    NoticePriority,
    RoomType,
    UserRole,
    VehicleType,
)
from app.schemas.billing import ElectricityBillCreate, PaymentCreate
from app.schemas.registration import SignupRequest
from app.schemas.tenant import TenantCreate
from app.services import billing, registrations, tenants
from app.services.common import add_months, money
from app.services.documents import AuditContext
from app.services.property import sync_room_beds

logging.basicConfig(level=logging.INFO, format="%(message)s")
log = logging.getLogger("seed")
random.seed(42)

FIRST_NAMES = ["Aarav", "Vivaan", "Aditya", "Rohan", "Arjun", "Ishaan", "Kabir", "Rahul", "Karan", "Nikhil",
               "Priya", "Ananya", "Sneha", "Pooja", "Kavya", "Meera", "Diya", "Riya", "Neha", "Sara"]
LAST_NAMES = ["Sharma", "Verma", "Iyer", "Reddy", "Nair", "Gupta", "Patel", "Rao", "Menon", "Singh"]

BRANCHES = [
    {"name": "Sunrise Residency", "code": "SUN", "address": "14, 5th Cross, Koramangala", "city": "Bengaluru",
     "state": "Karnataka", "pincode": "560034", "phone": "+91 98450 11111", "electricity_rate": money(9)},
    {"name": "Green Nest PG", "code": "GRN", "address": "Plot 22, HITEC City Road", "city": "Hyderabad",
     "state": "Telangana", "pincode": "500081", "phone": "+91 98450 22222", "electricity_rate": money(8)},
]


APPLICANTS = [
    {"full_name": "Tanvi Kulkarni", "email": "tanvi.k@example.com", "phone": "9811100001", "username": "tanvi.k",
     "gender": "female", "occupation": "UX Designer", "id_proof_type": "aadhaar", "id_proof_number": "4821 7730 1956"},
    {"full_name": "Mohit Bansal", "email": "mohit.b@example.com", "phone": "9811100002", "username": "mohit_b",
     "gender": "male", "occupation": "Student", "id_proof_type": "driving_license", "id_proof_number": "KA0520240012345"},
]


def sample_id_card(name: str, number: str) -> bytes:
    """A clearly fake ID card image for demo applications."""
    from PIL import Image, ImageDraw

    image = Image.new("RGB", (640, 400), (236, 240, 255))
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 0, 640, 70), fill=(79, 70, 229))
    draw.text((24, 24), "SAMPLE IDENTITY CARD - DEMO ONLY", fill=(255, 255, 255))
    draw.rectangle((24, 100, 184, 300), outline=(79, 70, 229), width=3)
    draw.text((60, 190), "PHOTO", fill=(120, 120, 160))
    for offset, line in enumerate([f"Name: {name}", f"Number: {number}", "Issued by: Demo Authority"]):
        draw.text((210, 120 + offset * 40), line, fill=(30, 30, 60))
    buffer = io.BytesIO()
    image.save(buffer, format="JPEG", quality=90)
    return buffer.getvalue()


def seed_applications(db) -> None:
    if db.scalar(select(TenantApplication.id).limit(1)):
        return
    branch = db.scalar(select(Branch).order_by(Branch.id))
    if branch is None:
        return
    for spec in APPLICANTS:
        data = SignupRequest(
            **spec, password="Welcome@123", branch_id=branch.id, permanent_address="Demo address, Pune",
            preferred_check_in_date=date.today(), consent=True,
        )
        files = [("id-front.jpg", sample_id_card(spec["full_name"], spec["id_proof_number"]))]
        registrations.submit_application(db, data, files, AuditContext(actor=None))
    db.commit()
    log.info("Added %d pending tenant applications (password Welcome@123 after approval).", len(APPLICANTS))


def main() -> None:
    bootstrap_admin()
    db = SessionLocal()
    if db.scalar(select(Branch.id).limit(1)):
        log.info("Branches already exist; skipping core demo data.")
        seed_applications(db)
        return

    today = date.today()
    current_month = today.replace(day=1)
    months = [add_months(current_month, offset) for offset in (-2, -1, 0)]
    admin = db.scalar(select(User).where(User.role == UserRole.ADMIN))
    phone_counter = 9800000000
    all_tenants = []

    for spec in BRANCHES:
        branch = Branch(**spec, parking_fee_two_wheeler=money(300), parking_fee_four_wheeler=money(1200),
                        total_parking_slots=30, amenities="WiFi, Laundry, Meals, Housekeeping, CCTV")
        db.add(branch)
        db.flush()

        db.add(User(email=f"manager.{spec['code'].lower()}@pgms.com", full_name=f"{spec['city']} Manager",
                    phone=str(phone_counter), hashed_password=hash_password("Manager@123"),
                    role=UserRole.MANAGER, branch_id=branch.id))
        phone_counter += 1

        rooms = []
        for floor in (1, 2):
            for n, (rtype, cap, rent) in enumerate(
                [(RoomType.SINGLE, 1, 12000), (RoomType.DOUBLE, 2, 8500), (RoomType.TRIPLE, 3, 7000)], start=1
            ):
                room = Room(branch_id=branch.id, room_number=f"{floor}0{n}", floor=floor, room_type=rtype,
                            rent_per_bed=money(rent), has_ac=rtype == RoomType.SINGLE,
                            has_attached_bathroom=rtype != RoomType.TRIPLE, meter_number=f"MTR-{spec['code']}-{floor}0{n}")
                room.beds = []
                sync_room_beds(room, cap)
                db.add(room)
                rooms.append(room)
        db.flush()

        beds = [bed for room in rooms for bed in room.beds]
        for bed in beds[: int(len(beds) * 0.8)]:
            first, last = random.choice(FIRST_NAMES), random.choice(LAST_NAMES)
            phone = str(phone_counter)
            phone_counter += 1
            tenant = tenants.onboard_tenant(db, TenantCreate(
                full_name=f"{first} {last}",
                email=f"{first.lower()}.{last.lower()}.{phone[-4:]}@example.com",
                phone=phone,
                branch_id=branch.id,
                bed_id=bed.id,
                check_in_date=add_months(months[0], -random.randint(0, 6)).replace(day=random.randint(1, 20)),
                security_deposit=float(bed.room.rent_per_bed) * 2,
                occupation=random.choice(["Software Engineer", "Student", "Analyst", "Designer"]),
                id_proof_type="Aadhaar",
                id_proof_number=str(random.randint(10**11, 10**12 - 1)),
                emergency_contact_name="Parent",
                emergency_contact_phone=f"9{random.randint(10**8, 10**9 - 1)}",
            ))
            db.flush()
            if random.random() < 0.35:
                vtype = random.choice([VehicleType.TWO_WHEELER, VehicleType.TWO_WHEELER, VehicleType.FOUR_WHEELER])
                db.add(Vehicle(
                    tenant_id=tenant.id, branch_id=branch.id, vehicle_type=vtype,
                    registration_number=f"{spec['code'][:2]}{random.randint(10, 99)}AB{random.randint(1000, 9999)}",
                    make_model=random.choice(["Honda Activa", "Royal Enfield", "Maruti Swift", "Hyundai i20"]),
                    parking_slot=f"P{len(all_tenants) + 1}",
                    monthly_fee=branch.parking_fee_four_wheeler if vtype == VehicleType.FOUR_WHEELER
                    else branch.parking_fee_two_wheeler,
                ))
            all_tenants.append(tenant)
        db.flush()

        for month in months:
            for room in rooms:
                last = billing.last_reading(db, room.id, before=month)
                start = float(last.current_reading) if last else 1000.0
                billing.create_electricity_bill(db, ElectricityBillCreate(
                    room_id=room.id, billing_month=month, previous_reading=start,
                    current_reading=start + random.randint(60, 220),
                ))
            db.flush()
            created, _, _ = billing.generate_invoices(db, branch.id, month, due_day=5)
            db.flush()
            for invoice in created:
                if month < current_month or random.random() < 0.5:
                    amount = invoice.balance if random.random() < 0.85 else money(invoice.balance / 2)
                    billing.record_payment(db, invoice, PaymentCreate(
                        amount=float(amount), method=random.choice(["upi", "cash", "bank_transfer"]),
                        paid_on=min(month.replace(day=random.randint(1, 10)), today),
                    ), admin)
        db.flush()

        db.add(Notice(branch_id=branch.id, title="Monthly pest control",
                      content="Pest control will be carried out on all floors this Saturday between 10 AM and 1 PM.",
                      category=NoticeCategory.MAINTENANCE, priority=NoticePriority.IMPORTANT,
                      published_by_id=admin.id))

    complaints = [
        (ComplaintCategory.INTERNET, "WiFi very slow on 2nd floor", ComplaintPriority.HIGH, ComplaintStatus.OPEN),
        (ComplaintCategory.PLUMBING, "Leaking tap in bathroom", ComplaintPriority.MEDIUM, ComplaintStatus.IN_PROGRESS),
        (ComplaintCategory.ELECTRICAL, "Fan making noise", ComplaintPriority.LOW, ComplaintStatus.RESOLVED),
        (ComplaintCategory.FOOD, "Dinner served late", ComplaintPriority.MEDIUM, ComplaintStatus.OPEN),
        (ComplaintCategory.CLEANING, "Room not cleaned for 3 days", ComplaintPriority.HIGH, ComplaintStatus.OPEN),
    ]
    for tenant, (category, title, priority, status) in zip(random.sample(all_tenants, len(complaints)), complaints):
        db.add(Complaint(tenant_id=tenant.id, branch_id=tenant.branch_id, category=category, title=title,
                         description=f"{title}. Please look into this at the earliest.", priority=priority,
                         status=status))

    db.add(Notice(title="Rent due reminder", content="Rent for this month is due by the 5th. Late fee applies after.",
                  category=NoticeCategory.PAYMENT, priority=NoticePriority.URGENT, is_pinned=True,
                  published_by_id=admin.id))
    db.commit()
    seed_applications(db)

    sample = all_tenants[0]
    log.info("Seed complete: %d branches, %d tenants.", len(BRANCHES), len(all_tenants))
    log.info("Admin login:   %s / %s", settings.FIRST_ADMIN_EMAIL, settings.FIRST_ADMIN_PASSWORD)
    log.info("Manager login: manager.sun@pgms.com / Manager@123")
    log.info("Tenant login:  %s / %s (password defaults to phone number)", sample.phone, sample.phone)


if __name__ == "__main__":
    main()
