import os
import tempfile

os.environ["DATABASE_URL"] = "sqlite://"
os.environ["PUSH_NOTIFICATIONS_ENABLED"] = "false"
os.environ["STORAGE_BACKEND"] = "local"
os.environ["STORAGE_DIR"] = tempfile.mkdtemp(prefix="pgms-test-storage-")
os.environ["DOCUMENT_ENCRYPTION_KEYS"] = "Zx2Jt3cJ0mJ0sQ9n0kq8cX8b1f0n3r6x2Qw9hT5yV1A="
os.environ["AUTH_RATE_LIMIT_PER_MINUTE"] = "0"
os.environ["SIGNUP_RATE_LIMIT_PER_HOUR"] = "0"
os.environ["DOCUMENT_PURGE_INTERVAL_HOURS"] = "0"

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.security import hash_password
from app.db.base import Base
from app.db.session import get_db
from app.main import app
from app.models import User
from app.models.enums import UserRole

ADMIN_EMAIL = "admin@test.com"
ADMIN_PASSWORD = "Admin@1234"


@pytest.fixture()
def db_session():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)

    @event.listens_for(engine, "connect")
    def _fk(dbapi_connection, _):
        dbapi_connection.execute("PRAGMA foreign_keys=ON")

    Base.metadata.create_all(engine)
    TestingSession = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    with TestingSession() as session:
        session.add(
            User(
                email=ADMIN_EMAIL,
                full_name="Test Admin",
                hashed_password=hash_password(ADMIN_PASSWORD),
                role=UserRole.ADMIN,
            )
        )
        session.commit()
    yield TestingSession
    engine.dispose()


@pytest.fixture()
def client(db_session):
    def override_get_db():
        db = db_session()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


def login(client: TestClient, username: str, password: str) -> dict:
    response = client.post("/api/v1/auth/login", json={"username": username, "password": password})
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


@pytest.fixture()
def admin_headers(client):
    return login(client, ADMIN_EMAIL, ADMIN_PASSWORD)
