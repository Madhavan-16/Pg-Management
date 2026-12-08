import io
from datetime import date

from PIL import Image

from app.core.config import settings
from app.models import Document
from tests.conftest import login
from tests.test_workflows import API, create_branch, create_room, onboard


def jpeg_with_exif() -> bytes:
    image = Image.new("RGB", (64, 40), (200, 30, 30))
    exif = Image.Exif()
    exif[0x010F] = "SecretCameraMaker"  # Make
    buffer = io.BytesIO()
    image.save(buffer, format="JPEG", exif=exif.tobytes())
    return buffer.getvalue()


def signup_form(branch_id: int, **overrides) -> dict:
    form = {
        "full_name": "Priya Nair",
        "email": "priya@example.com",
        "phone": "9876500001",
        "username": "priya.nair",
        "password": "Secret123",
        "branch_id": str(branch_id),
        "gender": "female",
        "date_of_birth": "2000-04-12",
        "occupation": "Engineer",
        "id_proof_type": "aadhaar",
        "id_proof_number": "1234 5678 9012",
        "permanent_address": "22 Lake View, Kochi",
        "emergency_contact_name": "Ravi Nair",
        "emergency_contact_phone": "9876500099",
        "consent": "true",
    }
    form.update(overrides)
    return form


def submit_signup(client, branch_id, files=None, **overrides):
    files = files if files is not None else [("documents", ("aadhaar front.jpg", jpeg_with_exif(), "image/jpeg"))]
    return client.post(f"{API}/auth/signup", data=signup_form(branch_id, **overrides), files=files)


def test_signup_approval_flow_and_document_security(client, admin_headers, db_session):
    branch = create_branch(client, admin_headers)
    room = create_room(client, admin_headers, branch["id"], capacity=2, rent=9000)
    bed_id = room["beds"][0]["id"]

    branches = client.get(f"{API}/auth/signup/branches").json()
    assert [b["name"] for b in branches] == ["Sunrise PG"]
    assert client.get(f"{API}/auth/signup/username-available", params={"username": "Priya.Nair"}).json()["available"]

    response = submit_signup(client, branch["id"])
    assert response.status_code == 201, response.text
    application_id = response.json()["application_id"]
    assert response.json()["status"] == "pending"

    taken = client.get(f"{API}/auth/signup/username-available", params={"username": "priya.nair"}).json()
    assert taken["available"] is False
    duplicate = submit_signup(client, branch["id"])
    assert duplicate.status_code == 409

    pending_login = client.post(f"{API}/auth/login", json={"username": "priya.nair", "password": "Secret123"})
    assert pending_login.status_code == 401
    assert pending_login.json()["code"] == "approval_pending"

    assert client.get(f"{API}/applications/pending-count", headers=admin_headers).json() == {"pending": 1}
    detail = client.get(f"{API}/applications/{application_id}", headers=admin_headers).json()
    assert detail["id_proof_type"] == "Aadhaar"
    assert detail["id_proof_number"] == "1234 5678 9012"
    assert len(detail["documents"]) == 1
    document = detail["documents"][0]
    assert document["document_number_masked"] == "XXXXXXXX9012"
    assert document["content_type"] == "image/jpeg"

    # The file at rest is ciphertext, and the ID number column is encrypted.
    with db_session() as session:
        stored = session.get(Document, document["id"])
        blob = (settings.storage_path / stored.storage_key[:2] / stored.storage_key).read_bytes()
        assert not blob.startswith(b"\xff\xd8") and b"SecretCameraMaker" not in blob
        raw = session.connection().exec_driver_sql(
            "select id_proof_number from tenant_applications where id = ?", (application_id,)
        ).scalar()
        assert raw.startswith("gAAAAA") and "9012" not in raw

    file_response = client.get(f"{API}/documents/{document['id']}/file", headers=admin_headers)
    assert file_response.status_code == 200
    assert file_response.headers["content-type"] == "image/jpeg"
    assert "no-store" in file_response.headers["cache-control"]
    assert file_response.content.startswith(b"\xff\xd8")
    assert b"SecretCameraMaker" not in file_response.content  # EXIF stripped by re-encoding

    log = client.get(f"{API}/documents/{document['id']}/access-log", headers=admin_headers).json()
    assert [entry["action"] for entry in log] == ["view", "upload"]

    approved = client.post(
        f"{API}/applications/{application_id}/approve",
        json={"bed_id": bed_id, "check_in_date": str(date.today()), "security_deposit": 9000},
        headers=admin_headers,
    )
    assert approved.status_code == 200, approved.text
    assert approved.json()["status"] == "approved"
    tenant_id = approved.json()["tenant_id"]
    tenant = client.get(f"{API}/tenants/{tenant_id}", headers=admin_headers).json()
    assert tenant["monthly_rent"] == 9000 and tenant["bed_id"] == bed_id
    assert tenant["username"] == "priya.nair"

    tenant_headers = login(client, "Priya.Nair", "Secret123")
    mine = client.get(f"{API}/me/documents", headers=tenant_headers).json()
    assert [d["id"] for d in mine] == [document["id"]]
    assert client.get(f"{API}/documents/{document['id']}/file", headers=tenant_headers).status_code == 200
    assert client.get(f"{API}/applications", headers=tenant_headers).status_code == 403

    # Another tenant cannot see Priya's document.
    other = onboard(client, admin_headers, branch["id"], room["beds"][1]["id"], "x@example.com", "9000000077")
    other_headers = login(client, "9000000077", "9000000077")
    assert client.get(f"{API}/documents/{document['id']}/file", headers=other_headers).status_code == 404
    assert other["id"] != tenant_id

    # Staff verify; verified documents can no longer be deleted by the tenant.
    verified = client.patch(f"{API}/documents/{document['id']}/verify", json={"verified": True}, headers=admin_headers)
    assert verified.json()["is_verified"] is True
    assert client.delete(f"{API}/documents/{document['id']}", headers=tenant_headers).status_code == 403

    # Tenant can add another document themselves.
    upload = client.post(
        f"{API}/me/documents",
        data={"doc_type": "pan", "document_number": "ABCDE1234F"},
        files={"file": ("pan.png", _png(), "image/png")},
        headers=tenant_headers,
    )
    assert upload.status_code == 201, upload.text
    assert upload.json()["document_number_masked"] == "XXXXXX234F"
    assert client.delete(f"{API}/documents/{upload.json()['id']}", headers=tenant_headers).status_code == 200


def _png() -> bytes:
    buffer = io.BytesIO()
    Image.new("RGBA", (20, 20), (0, 0, 255, 128)).save(buffer, format="PNG")
    return buffer.getvalue()


def test_rejection_purges_documents_and_allows_reapply(client, admin_headers, db_session):
    branch = create_branch(client, admin_headers)
    application_id = submit_signup(client, branch["id"]).json()["application_id"]

    rejected = client.post(
        f"{API}/applications/{application_id}/reject", json={"reason": "ID photo is blurry"}, headers=admin_headers
    )
    assert rejected.status_code == 200
    assert rejected.json()["documents"] == []
    assert rejected.json()["id_proof_number"] is None
    with db_session() as session:
        assert session.query(Document).count() == 0

    response = client.post(f"{API}/auth/login", json={"username": "priya@example.com", "password": "Secret123"})
    assert response.json()["code"] == "registration_rejected"
    assert "blurry" in response.json()["detail"]

    again = submit_signup(client, branch["id"], password="NewSecret456")
    assert again.status_code == 201, again.text
    assert again.json()["application_id"] == application_id
    assert client.get(f"{API}/applications/pending-count", headers=admin_headers).json() == {"pending": 1}


def test_signup_validation_and_file_checks(client, admin_headers):
    branch = create_branch(client, admin_headers)

    no_consent = submit_signup(client, branch["id"], consent="false")
    assert no_consent.status_code == 422
    weak = submit_signup(client, branch["id"], password="onlyletters")
    assert weak.status_code == 422
    bad_username = submit_signup(client, branch["id"], username="12345")
    assert bad_username.status_code == 422

    text_file = submit_signup(client, branch["id"], files=[("documents", ("id.jpg", b"not an image", "image/jpeg"))])
    assert text_file.status_code == 400
    assert "JPEG" in text_file.json()["detail"]

    malicious_pdf = b"%PDF-1.4\n1 0 obj << /OpenAction << /JS (app.alert(1)) >> >>\nendobj\n%%EOF"
    pdf = submit_signup(client, branch["id"], files=[("documents", ("id.pdf", malicious_pdf, "application/pdf"))])
    assert pdf.status_code == 400

    clean_pdf = b"%PDF-1.4\n1 0 obj << /Type /Catalog >>\nendobj\ntrailer << /Root 1 0 R >>\n%%EOF\n"
    ok = submit_signup(client, branch["id"], files=[("documents", ("id.pdf", clean_pdf, "application/pdf"))])
    assert ok.status_code == 201, ok.text


def test_manager_cannot_review_other_branch(client, admin_headers):
    home = create_branch(client, admin_headers)
    other = create_branch(client, admin_headers, name="Other PG", code="OTH")
    manager = client.post(
        f"{API}/users",
        json={
            "email": "manager@example.com",
            "full_name": "Branch Manager",
            "password": "Manager123",
            "role": "manager",
            "branch_id": home["id"],
        },
        headers=admin_headers,
    )
    assert manager.status_code == 201, manager.text
    manager_headers = login(client, "manager@example.com", "Manager123")

    application_id = submit_signup(client, other["id"]).json()["application_id"]
    detail = client.get(f"{API}/applications/{application_id}", headers=admin_headers).json()
    document_id = detail["documents"][0]["id"]

    assert client.get(f"{API}/applications/{application_id}", headers=manager_headers).status_code == 403
    assert client.get(f"{API}/documents/{document_id}/file", headers=manager_headers).status_code == 403
    assert client.get(f"{API}/applications", headers=manager_headers).json()["total"] == 0
