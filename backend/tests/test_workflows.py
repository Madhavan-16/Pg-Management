from datetime import date

from tests.conftest import login

API = "/api/v1"


def create_branch(client, headers, name="Sunrise PG", code="SUN"):
    response = client.post(
        f"{API}/branches",
        json={
            "name": name,
            "code": code,
            "address": "12 MG Road",
            "city": "Bengaluru",
            "electricity_rate": 10,
            "parking_fee_two_wheeler": 300,
            "parking_fee_four_wheeler": 1000,
        },
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


def create_room(
    client, headers, branch_id, number="101", capacity=2, rent=8000, floor=0, is_hall=False, has_attached_bathroom=False
):
    response = client.post(
        f"{API}/rooms",
        json={
            "branch_id": branch_id,
            "room_number": number,
            "capacity": capacity,
            "rent_per_bed": rent,
            "floor": floor,
            "is_hall": is_hall,
            "has_attached_bathroom": has_attached_bathroom,
        },
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


def onboard(client, headers, branch_id, bed_id, email, phone, check_in="2026-01-01"):
    response = client.post(
        f"{API}/tenants",
        json={
            "full_name": f"Tenant {phone[-2:]}",
            "email": email,
            "phone": phone,
            "branch_id": branch_id,
            "bed_id": bed_id,
            "check_in_date": check_in,
            "security_deposit": 10000,
        },
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_health_and_auth(client, admin_headers):
    assert client.get("/health").json()["status"] == "ok"
    me = client.get(f"{API}/auth/me", headers=admin_headers).json()
    assert me["role"] == "admin"
    assert client.get(f"{API}/auth/me").status_code == 401
    bad = client.post(f"{API}/auth/login", json={"username": "admin@test.com", "password": "nope"})
    assert bad.status_code == 401


def test_room_creates_beds_and_capacity_sync(client, admin_headers):
    branch = create_branch(client, admin_headers)
    room = create_room(client, admin_headers, branch["id"], capacity=3)
    assert [b["bed_label"] for b in room["beds"]] == ["A", "B", "C"]
    assert room["room_type"] == "triple"

    updated = client.patch(
        f"{API}/rooms/{room['id']}", json={"capacity": 2, "room_type": "single"}, headers=admin_headers
    ).json()
    assert len(updated["beds"]) == 2
    assert updated["room_type"] == "double"
    branch_out = client.get(f"{API}/branches/{branch['id']}", headers=admin_headers).json()
    assert branch_out["total_beds"] == 2

    dorm = create_room(client, admin_headers, branch["id"], number="102", capacity=6)
    assert dorm["room_type"] == "dormitory"


def test_first_floor_five_meters_room_hall_and_attached_baths(client, admin_headers):
    """3 bedrooms + hall, 5 meters: R2/R3 own meter (attached bath); R1 + hall each have a meter + share one bath meter."""
    branch = create_branch(client, admin_headers)
    r1 = create_room(client, admin_headers, branch["id"], number="1", capacity=2, floor=1)
    r2 = create_room(client, admin_headers, branch["id"], number="2", capacity=2, floor=1, has_attached_bathroom=True)
    r3 = create_room(client, admin_headers, branch["id"], number="3", capacity=2, floor=1, has_attached_bathroom=True)
    hall = create_room(client, admin_headers, branch["id"], number="Hall", capacity=4, floor=1, is_hall=True)

    bath = client.post(
        f"{API}/shared-areas",
        json={"branch_id": branch["id"], "name": "Bath R1 & Hall", "room_ids": [r1["id"], hall["id"]]},
        headers=admin_headers,
    ).json()

    t_r1 = onboard(client, admin_headers, branch["id"], r1["beds"][0]["id"], "r1@t.com", "9200000001")
    t_r2a = onboard(client, admin_headers, branch["id"], r2["beds"][0]["id"], "r2a@t.com", "9200000002")
    t_r2b = onboard(client, admin_headers, branch["id"], r2["beds"][1]["id"], "r2b@t.com", "9200000003")
    t_r3 = onboard(client, admin_headers, branch["id"], r3["beds"][0]["id"], "r3@t.com", "9200000004")
    t_h1 = onboard(client, admin_headers, branch["id"], hall["beds"][0]["id"], "h1@t.com", "9200000005")
    t_h2 = onboard(client, admin_headers, branch["id"], hall["beds"][1]["id"], "h2@t.com", "9200000006")

    month = "2026-03"
    # rate = 10. Units chosen so totals are easy: 10, 20, 30, 40, 30 units → ₹100,200,300,400,300
    for room, units in [(r1, 10), (r2, 20), (r3, 30), (hall, 40)]:
        bill = client.post(
            f"{API}/electricity",
            json={"room_id": room["id"], "billing_month": month, "previous_reading": 0, "current_reading": units},
            headers=admin_headers,
        )
        assert bill.status_code == 201, bill.text
    shared = client.post(
        f"{API}/electricity",
        json={"shared_area_id": bath["id"], "billing_month": month, "previous_reading": 0, "current_reading": 30},
        headers=admin_headers,
    )
    assert shared.status_code == 201, shared.text
    assert shared.json()["occupant_count"] == 3  # 1 in R1 + 2 in hall
    assert shared.json()["per_tenant_amount"] == 100

    client.post(f"{API}/invoices/generate", json={"branch_id": branch["id"], "billing_month": "2026-04"}, headers=admin_headers)
    by_tenant = {
        i["tenant_id"]: i["electricity_amount"]
        for i in client.get(f"{API}/invoices", params={"month": "2026-04"}, headers=admin_headers).json()["items"]
    }
    # R1 meter: 100/1; bath: 100. R2: 200/2=100 each. R3: 300/1. Hall: 400/2=200 each + bath 100.
    assert by_tenant[t_r1["id"]] == 200
    assert by_tenant[t_r2a["id"]] == 100 and by_tenant[t_r2b["id"]] == 100
    assert by_tenant[t_r3["id"]] == 300
    assert by_tenant[t_h1["id"]] == 300 and by_tenant[t_h2["id"]] == 300


def test_shared_bathroom_meter_split_between_room_and_hall(client, admin_headers):
    branch = create_branch(client, admin_headers)
    room = create_room(client, admin_headers, branch["id"], number="101", capacity=2)
    hall = create_room(client, admin_headers, branch["id"], number="Hall", capacity=4, is_hall=True)
    other = create_room(client, admin_headers, branch["id"], number="102", capacity=1)
    upstairs = create_room(client, admin_headers, branch["id"], number="201", floor=2, is_hall=True)

    too_few = client.post(
        f"{API}/shared-areas",
        json={"branch_id": branch["id"], "name": "Bathroom", "room_ids": [room["id"]]},
        headers=admin_headers,
    )
    assert too_few.status_code == 422
    other_branch = create_branch(client, admin_headers, name="Moonlight PG", code="MOON")
    foreign = create_room(client, admin_headers, other_branch["id"], number="201")
    mixed = client.post(
        f"{API}/shared-areas",
        json={"branch_id": branch["id"], "name": "Bathroom", "room_ids": [room["id"], foreign["id"]]},
        headers=admin_headers,
    )
    assert mixed.status_code == 400

    two_rooms = client.post(
        f"{API}/shared-areas",
        json={"branch_id": branch["id"], "name": "Bathroom", "room_ids": [room["id"], other["id"]]},
        headers=admin_headers,
    )
    assert two_rooms.status_code == 400
    wrong_floor = client.post(
        f"{API}/shared-areas",
        json={"branch_id": branch["id"], "name": "Bathroom", "room_ids": [room["id"], upstairs["id"]]},
        headers=admin_headers,
    )
    assert wrong_floor.status_code == 400

    area = client.post(
        f"{API}/shared-areas",
        json={"branch_id": branch["id"], "name": "Bathroom - 101 & Hall", "meter_number": "MTR-B1",
              "room_ids": [room["id"], hall["id"]]},
        headers=admin_headers,
    )
    assert area.status_code == 201, area.text
    area = area.json()
    assert sorted(area["room_ids"]) == sorted([room["id"], hall["id"]])
    assert area["room_id"] == room["id"] and area["hall_id"] == hall["id"]
    again = client.post(
        f"{API}/shared-areas",
        json={"branch_id": branch["id"], "name": "Bathroom 2", "room_ids": [other["id"], hall["id"]]},
        headers=admin_headers,
    )
    assert again.status_code == 400
    assert client.patch(f"{API}/rooms/{hall['id']}", json={"is_hall": False}, headers=admin_headers).status_code == 400
    assert client.patch(f"{API}/rooms/{room['id']}", json={"floor": 3}, headers=admin_headers).status_code == 400
    assert client.delete(f"{API}/rooms/{hall['id']}", headers=admin_headers).status_code == 400
    rooms = {r["room_number"]: r for r in client.get(f"{API}/rooms", headers=admin_headers).json()}
    assert rooms["101"]["shared_areas"] == [{"id": area["id"], "name": "Bathroom - 101 & Hall"}]
    assert rooms["101"]["bathroom_partner"] == "Hall"
    assert rooms["Hall"]["is_hall"] is True and rooms["Hall"]["bathroom_partner"] == "Room 101"
    assert rooms["102"]["shared_areas"] == [] and rooms["102"]["bathroom_partner"] is None

    # One tenant in room 101, two in the hall, one in 102 (not linked to the bathroom)
    t_room = onboard(client, admin_headers, branch["id"], room["beds"][0]["id"], "r1@test.com", "9100000001")
    t_hall1 = onboard(client, admin_headers, branch["id"], hall["beds"][0]["id"], "h1@test.com", "9100000002")
    t_hall2 = onboard(client, admin_headers, branch["id"], hall["beds"][1]["id"], "h2@test.com", "9100000003")
    t_other = onboard(client, admin_headers, branch["id"], other["beds"][0]["id"], "o1@test.com", "9100000004")

    both = client.post(
        f"{API}/electricity",
        json={"room_id": room["id"], "shared_area_id": area["id"], "billing_month": "2026-01", "current_reading": 10},
        headers=admin_headers,
    )
    assert both.status_code == 422

    hall_bill = client.post(
        f"{API}/electricity",
        json={"room_id": hall["id"], "billing_month": "2026-01", "previous_reading": 0, "current_reading": 20},
        headers=admin_headers,
    ).json()
    assert hall_bill["per_tenant_amount"] == 100  # 200 total, 2 hall tenants
    room_bill = client.post(
        f"{API}/electricity",
        json={"room_id": room["id"], "billing_month": "2026-01", "previous_reading": 0, "current_reading": 50},
        headers=admin_headers,
    ).json()
    assert room_bill["per_tenant_amount"] == 500  # room 101 only, not split with hall
    shared_bill = client.post(
        f"{API}/electricity",
        json={"shared_area_id": area["id"], "billing_month": "2026-01", "previous_reading": 100, "current_reading": 130},
        headers=admin_headers,
    )
    assert shared_bill.status_code == 201, shared_bill.text
    shared_bill = shared_bill.json()
    assert shared_bill["total_amount"] == 300 and shared_bill["occupant_count"] == 3
    assert shared_bill["per_tenant_amount"] == 100
    assert shared_bill["room_id"] is None and shared_bill["meter_label"].startswith("Bathroom - 101 & Hall")

    last = client.get(f"{API}/electricity/shared-areas/{area['id']}/last-reading", headers=admin_headers).json()
    assert last["last_reading"] == 130 and last["rate_per_unit"] == 10
    dup = client.post(
        f"{API}/electricity",
        json={"shared_area_id": area["id"], "billing_month": "2026-01", "current_reading": 140},
        headers=admin_headers,
    )
    assert dup.status_code == 409

    client.post(f"{API}/invoices/generate", json={"branch_id": branch["id"], "billing_month": "2026-01"},
                headers=admin_headers)
    january = client.get(f"{API}/invoices", params={"month": "2026-01"}, headers=admin_headers).json()["items"]
    # January rent is collected in January; the January meter is collected with February's rent.
    assert {i["tenant_id"]: i["electricity_amount"] for i in january} == {
        t_room["id"]: 0, t_hall1["id"]: 0, t_hall2["id"]: 0, t_other["id"]: 0
    }
    february = client.post(
        f"{API}/invoices/generate", json={"branch_id": branch["id"], "billing_month": "2026-02"}, headers=admin_headers
    )
    assert february.status_code == 200, february.text
    assert february.json()["created"] == 4
    invoices = client.get(f"{API}/invoices", params={"month": "2026-02"}, headers=admin_headers).json()["items"]
    electricity = {i["tenant_id"]: i["electricity_amount"] for i in invoices}
    assert electricity == {t_room["id"]: 600, t_hall1["id"]: 200, t_hall2["id"]: 200, t_other["id"]: 0}
    again = client.post(
        f"{API}/invoices/generate", json={"branch_id": branch["id"], "billing_month": "2026-02"}, headers=admin_headers
    ).json()
    assert again["created"] == 0 and again["updated"] == 4 and again["skipped"] == 0
    assert len(client.get(f"{API}/invoices", params={"month": "2026-02"}, headers=admin_headers).json()["items"]) == 4

    report = client.get(f"{API}/reports/electricity", params={"month": "2026-01"}, headers=admin_headers).json()
    assert any(row["room"].startswith("Bathroom - 101 & Hall") for row in report["rows"])

    assert client.delete(f"{API}/shared-areas/{area['id']}", headers=admin_headers).status_code == 200
    remaining = client.get(f"{API}/electricity", params={"month": "2026-01"}, headers=admin_headers).json()
    assert {b["room_id"] for b in remaining} == {room["id"], hall["id"]}
    assert all(b["shared_area_id"] is None for b in remaining)


def test_full_tenant_billing_lifecycle(client, admin_headers):
    branch = create_branch(client, admin_headers)
    room = create_room(client, admin_headers, branch["id"], capacity=2, rent=8000)
    bed_a, bed_b = room["beds"]

    t1 = onboard(client, admin_headers, branch["id"], bed_a["id"], "t1@test.com", "9000000001")
    t2 = onboard(client, admin_headers, branch["id"], bed_b["id"], "t2@test.com", "9000000002", "2026-01-16")
    assert t1["monthly_rent"] == 8000 and t1["room_number"] == "101"
    moved = client.patch(f"{API}/tenants/{t1['id']}", json={"check_in_date": "2025-12-15"}, headers=admin_headers)
    assert moved.status_code == 200, moved.text
    assert moved.json()["check_in_date"] == "2025-12-15"

    # Bed is now unavailable
    dup = client.post(
        f"{API}/tenants",
        json={"full_name": "Xavier", "email": "x@test.com", "phone": "9000000009", "branch_id": branch["id"],
              "bed_id": bed_a["id"], "check_in_date": "2026-01-01"},
        headers=admin_headers,
    )
    assert dup.status_code == 400

    vehicle = client.post(
        f"{API}/vehicles",
        json={"tenant_id": t1["id"], "vehicle_type": "two_wheeler", "registration_number": "ka 01 ab 1234",
              "parking_slot": "P1"},
        headers=admin_headers,
    )
    assert vehicle.status_code == 201, vehicle.text
    assert vehicle.json()["registration_number"] == "KA01AB1234"
    assert vehicle.json()["monthly_fee"] == 300

    bill = client.post(
        f"{API}/electricity",
        json={"room_id": room["id"], "billing_month": "2026-01", "previous_reading": 1000, "current_reading": 1150},
        headers=admin_headers,
    )
    assert bill.status_code == 201, bill.text
    assert bill.json()["total_amount"] == 1500 and bill.json()["per_tenant_amount"] == 750

    gen = client.post(
        f"{API}/invoices/generate",
        json={"branch_id": branch["id"], "billing_month": "2026-01", "due_day": 10},
        headers=admin_headers,
    ).json()
    assert gen["created"] == 2 and gen["updated"] == 0
    again = client.post(
        f"{API}/invoices/generate", json={"branch_id": branch["id"], "billing_month": "2026-01"}, headers=admin_headers
    ).json()
    assert again == {"created": 0, "updated": 2, "skipped": 0, "invoice_ids": []}

    invoices = client.get(f"{API}/invoices", params={"month": "2026-01"}, headers=admin_headers).json()["items"]
    assert len(invoices) == 2
    by_tenant = {i["tenant_id"]: i for i in invoices}
    # Full January rent, due by the chosen day. January's meter is billed on the February invoice.
    assert by_tenant[t1["id"]]["rent_amount"] == 8000
    assert by_tenant[t1["id"]]["electricity_amount"] == 0
    assert by_tenant[t1["id"]]["total_amount"] == 8000 + 300
    assert by_tenant[t1["id"]]["due_date"] == "2026-01-10"
    assert by_tenant[t2["id"]]["rent_amount"] == 8000
    feb_gen = client.post(
        f"{API}/invoices/generate", json={"branch_id": branch["id"], "billing_month": "2026-02"}, headers=admin_headers
    ).json()
    assert feb_gen["created"] == 2
    feb = {i["tenant_id"]: i for i in client.get(f"{API}/invoices", params={"month": "2026-02"}, headers=admin_headers).json()["items"]}
    assert feb[t1["id"]]["rent_amount"] == 8000 and feb[t1["id"]]["electricity_amount"] == 750
    assert feb[t2["id"]]["electricity_amount"] == 750

    inv = by_tenant[t1["id"]]
    over = client.post(f"{API}/invoices/{inv['id']}/payments", json={"amount": 99999, "method": "cash"},
                       headers=admin_headers)
    assert over.status_code == 400
    pay = client.post(f"{API}/invoices/{inv['id']}/payments", json={"amount": 8300, "method": "upi"},
                      headers=admin_headers)
    assert pay.status_code == 201, pay.text
    detail = client.get(f"{API}/invoices/{inv['id']}", headers=admin_headers).json()
    assert detail["status"] == "paid" and detail["balance"] == 0 and len(detail["payments"]) == 1

    # Tenant portal
    tenant_headers = login(client, "9000000001", "9000000001")
    dash = client.get(f"{API}/me/dashboard", headers=tenant_headers).json()
    assert dash["tenant"]["id"] == t1["id"] and dash["outstanding_balance"] == 9050
    assert len(client.get(f"{API}/me/invoices", headers=tenant_headers).json()) == 2
    assert client.get(f"{API}/tenants", headers=tenant_headers).status_code == 403

    complaint = client.post(
        f"{API}/complaints",
        json={"category": "plumbing", "title": "Tap leaking", "description": "Bathroom tap leaks all night"},
        headers=tenant_headers,
    )
    assert complaint.status_code == 201, complaint.text
    cid = complaint.json()["id"]
    assert client.patch(f"{API}/complaints/{cid}", json={"status": "resolved"}, headers=tenant_headers).status_code == 403
    resolved = client.patch(f"{API}/complaints/{cid}", json={"status": "resolved", "resolution_notes": "Fixed"},
                            headers=admin_headers).json()
    assert resolved["status"] == "resolved" and resolved["resolved_at"]

    notifications = client.get(f"{API}/notifications", headers=tenant_headers).json()
    assert {n["type"] for n in notifications} >= {"invoice", "payment", "complaint"}

    notice = client.post(
        f"{API}/notices", json={"branch_id": branch["id"], "title": "Water outage", "content": "Sunday 10am-2pm"},
        headers=admin_headers,
    )
    assert notice.status_code == 201
    assert len(client.get(f"{API}/notices", headers=tenant_headers).json()) == 1

    # Dashboard & reports
    stats = client.get(f"{API}/dashboard", headers=admin_headers).json()
    assert stats["occupied_beds"] == 2 and stats["occupancy_rate"] == 100.0
    assert stats["active_tenants"] == 2
    collection = client.get(f"{API}/reports/collection", params={"month": "2026-01"}, headers=admin_headers).json()
    assert collection["summary"]["collected"] == 8300
    csv_resp = client.get(f"{API}/reports/dues", params={"format": "csv"}, headers=admin_headers)
    assert csv_resp.status_code == 200 and csv_resp.text.startswith("invoice,tenant")

    # Vacate frees the bed
    vacated = client.post(f"{API}/tenants/{t2['id']}/vacate", json={"check_out_date": str(date.today())},
                          headers=admin_headers).json()
    assert vacated["status"] == "vacated" and vacated["bed_id"] is None
    too_late = client.patch(
        f"{API}/tenants/{t2['id']}", json={"check_in_date": "2099-01-01"}, headers=admin_headers
    )
    assert too_late.status_code == 400
    available = client.get(f"{API}/beds/available", params={"branch_id": branch["id"]}, headers=admin_headers).json()
    assert [b["id"] for b in available] == [bed_b["id"]]


def test_manager_is_scoped_to_branch(client, admin_headers):
    b1 = create_branch(client, admin_headers, "Branch One", "B1")
    b2 = create_branch(client, admin_headers, "Branch Two", "B2")
    create_room(client, admin_headers, b2["id"], "201")

    created = client.post(
        f"{API}/users",
        json={"email": "mgr@test.com", "full_name": "Manager", "password": "Manager@123", "role": "manager",
              "branch_id": b1["id"]},
        headers=admin_headers,
    )
    assert created.status_code == 201, created.text
    mgr = login(client, "mgr@test.com", "Manager@123")

    branches = client.get(f"{API}/branches", headers=mgr).json()
    assert [b["id"] for b in branches] == [b1["id"]]
    assert client.get(f"{API}/rooms", headers=mgr).json() == []
    assert client.get(f"{API}/branches/{b2['id']}", headers=mgr).status_code == 403
    assert client.post(f"{API}/branches", json={}, headers=mgr).status_code in (403, 422)
    assert client.get(f"{API}/users", headers=mgr).status_code == 403
