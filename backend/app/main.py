import asyncio
import logging
import time
import uuid
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from sqlalchemy import inspect, select, text

from app.api.router import api_router
from app.core.config import settings
from app.core.exceptions import register_exception_handlers
from app.core.logging_config import setup_logging
from app.core.security import hash_password
from app.db.session import SessionLocal, engine
from app.models import User
from app.models.enums import UserRole
from app.services import documents as document_service

setup_logging(settings.LOG_LEVEL, settings.LOG_JSON)
logger = logging.getLogger("app")


BOOTSTRAP_LOCK_ID = 7_201_001
PURGE_LOCK_ID = 7_201_002


def acquire_job_lock(db, lock_id: int, wait: bool) -> bool:
    """Transaction-scoped PostgreSQL advisory lock so only one gunicorn worker runs a startup/background job."""
    if db.get_bind().dialect.name != "postgresql":
        return True
    if wait:
        db.execute(text("SELECT pg_advisory_xact_lock(:id)"), {"id": lock_id})
        return True
    return bool(db.scalar(text("SELECT pg_try_advisory_xact_lock(:id)"), {"id": lock_id}))


def bootstrap_admin() -> None:
    """Create the first admin account if the schema exists and no admin is present."""
    if not inspect(engine).has_table("users"):
        logger.warning("Database tables not found. Run `alembic upgrade head` before starting the API.")
        return
    with SessionLocal() as db:
        acquire_job_lock(db, BOOTSTRAP_LOCK_ID, wait=True)
        if db.scalar(select(User.id).where(User.role == UserRole.ADMIN).limit(1)):
            return
        db.add(
            User(
                email=settings.FIRST_ADMIN_EMAIL.lower(),
                full_name=settings.FIRST_ADMIN_NAME,
                hashed_password=hash_password(settings.FIRST_ADMIN_PASSWORD),
                role=UserRole.ADMIN,
            )
        )
        db.commit()
        logger.info("Created initial admin account %s", settings.FIRST_ADMIN_EMAIL)


def purge_expired_documents() -> None:
    if not inspect(engine).has_table("documents"):
        return
    with SessionLocal() as db:
        try:
            if not acquire_job_lock(db, PURGE_LOCK_ID, wait=False):
                return
            document_service.purge_expired_documents(db)
            db.commit()
        except Exception:
            db.rollback()
            logger.exception("Scheduled document purge failed")


async def document_retention_loop() -> None:
    interval = settings.DOCUMENT_PURGE_INTERVAL_HOURS * 3600
    while True:
        await run_in_threadpool(purge_expired_documents)
        await asyncio.sleep(interval)


def warn_insecure_configuration() -> None:
    if settings.FIRST_ADMIN_PASSWORD == "Admin@123":
        logger.warning("FIRST_ADMIN_PASSWORD is the default value; change the admin password after first login")
    if not settings.DOCUMENT_ENCRYPTION_KEYS:
        logger.warning("DOCUMENT_ENCRYPTION_KEYS is not set; documents use a development key derived from SECRET_KEY")
    if settings.is_production and any(origin.startswith("http://") for origin in settings.CORS_ORIGINS):
        logger.warning("CORS_ORIGINS contains non-HTTPS origins in production: %s", settings.CORS_ORIGINS)


@asynccontextmanager
async def lifespan(_: FastAPI):
    logger.info("Starting %s v%s (%s)", settings.APP_NAME, settings.APP_VERSION, settings.ENVIRONMENT)
    warn_insecure_configuration()
    bootstrap_admin()
    retention_task = None
    if settings.DOCUMENT_PURGE_INTERVAL_HOURS > 0:
        retention_task = asyncio.create_task(document_retention_loop())
    yield
    if retention_task:
        retention_task.cancel()
        with suppress(asyncio.CancelledError):
            await retention_task
    engine.dispose()
    logger.info("Shutdown complete")


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description=(
        "Multi-branch Paying Guest management API: branches, rooms & beds, tenant onboarding, parking, "
        "rent & electricity billing, complaints, notices, dashboards and reports.\n\n"
        "Authenticate with **Authorize** using an admin, manager or tenant account."
    ),
    openapi_url=f"{settings.API_V1_PREFIX}/openapi.json",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition", "X-Request-ID"],
)
app.add_middleware(GZipMiddleware, minimum_size=1024)
register_exception_handlers(app)


@app.middleware("http")
async def request_logging(request: Request, call_next):
    request_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex[:12]
    started = time.perf_counter()
    response = await call_next(request)
    duration_ms = round((time.perf_counter() - started) * 1000, 1)
    response.headers["X-Request-ID"] = request_id
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    if settings.is_production:
        response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    logger.info(
        "%s %s -> %s (%sms)",
        request.method,
        request.url.path,
        response.status_code,
        duration_ms,
        extra={
            "request_id": request_id,
            "method": request.method,
            "path": request.url.path,
            "status_code": response.status_code,
            "duration_ms": duration_ms,
        },
    )
    return response


app.include_router(api_router, prefix=settings.API_V1_PREFIX)


@app.get("/health", tags=["Health"])
def health():
    with engine.connect() as connection:
        connection.execute(text("SELECT 1"))
    return {"status": "ok", "version": settings.APP_VERSION, "environment": settings.ENVIRONMENT}
