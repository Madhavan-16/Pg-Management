# PG Management System

Multi-branch Paying Guest (PG) management platform with a FastAPI backend, a React admin/tenant web portal and a React Native (Expo) mobile app.

```
backend/   FastAPI + SQLAlchemy + Alembic API (SQLite in dev, PostgreSQL in prod)
web/       React + Vite + MUI admin console and tenant portal
mobile/    Expo + React Navigation app (tenant and staff experiences in one app)
deploy/    Caddyfile (HTTPS), backup and secret-generation scripts
```

## Features

| Area | What it does |
| --- | --- |
| Branches | Any number of PG properties, each with its own electricity rate and parking fees |
| Rooms & beds | Rooms auto-create beds from capacity; live bed status (available / occupied / maintenance) |
| Tenant sign-up | Prospective tenants create an account (username + password), fill in their details and upload ID proof; staff approve (assigning a bed and rent) or reject with a reason |
| ID documents | Encrypted upload, preview, verification and deletion of government ID proofs, with an access log |
| Tenant onboarding | Staff can still onboard directly: login, KYC details, bed allocation, deposit; transfer, notice period, check-out |
| Parking | Vehicle registry with slot conflict checks; monthly fee added to rent invoices |
| Electricity | Room meter readings; bill split equally between current occupants |
| Rent | Monthly invoice generation per branch (rent prorated by days, electricity share, parking), payments, overdue tracking |
| Complaints | Tenants raise, staff assign/resolve; push + in-app notifications on every status change |
| Notices | Branch-specific or global announcements with priority, pinning, expiry and push delivery |
| Dashboard | Occupancy, collections vs billing trend, dues, complaints by category, pending applications |
| Reports | Occupancy, rent collection, outstanding dues, electricity, tenant register; CSV export |

### Roles (RBAC)

- **Admin**: everything, across all branches; manages staff accounts.
- **Manager**: day-to-day operations limited to the assigned branch, including reviewing that branch's applications and documents (cannot create branches or staff).
- **Tenant**: own profile, ID documents, invoices, payments, complaints, notices.

Permissions are defined in `backend/app/core/permissions.py`, and branch scoping is enforced in `backend/app/api/deps.py`.

## Tenant sign-up and approval

1. On the login page (web or mobile) the tenant taps **Create an account**, chooses a username and password, enters personal details, picks the branch and uploads 1–4 photos/PDFs of an ID proof.
2. The account is created **inactive**. Signing in shows "awaiting approval". Admins and the branch manager get an in-app/push notification and a badge on **Applications**.
3. Staff open the application, view the documents, then either
   - **approve**: choose the bed, check-in date, rent and deposit. This creates the tenant profile, occupies the bed and activates the login, or
   - **reject** with a reason: the uploaded documents are deleted immediately. The applicant sees the reason at login and can apply again with the same username.
4. Tenants sign in with their username, phone number or email.

Set `SIGNUP_ENABLED=false` to turn self sign-up off.

## ID document security

- Each file is encrypted with its own random key (Fernet: AES-128-CBC + HMAC-SHA256). That key is encrypted with the master key(s) in `DOCUMENT_ENCRYPTION_KEYS` (envelope encryption). ID numbers are encrypted in the database too and only shown masked (`XXXXXXXX9012`).
- Files are stored outside the web root (local volume or S3 with server-side encryption on top). They are only served through the authenticated API with `no-store` caching, and every view/upload/verify/delete is written to an access log (who, when, IP).
- Uploads are limited to JPEG/PNG/WEBP/PDF (detected from file content, not the extension), 5 MB each. Images are re-encoded, which strips EXIF/GPS metadata. PDFs containing scripts, embedded files or auto-actions are rejected. A SHA-256 checksum detects tampering.
- Tenants see only their own documents and can't delete them once verified. Managers see only their branch.
- Retention: documents of vacated tenants are deleted `DOCUMENT_RETENTION_DAYS` (default 90) after check-out. Rejected applications are purged immediately.

Key management:

```bash
python -m app.cli generate-keys          # new SECRET_KEY + DOCUMENT_ENCRYPTION_KEYS
python -m app.cli rotate-document-keys   # after prepending a new key: re-encrypt with it, then drop the old key
python -m app.cli purge-documents        # apply the retention policy now
```

> **Back up `DOCUMENT_ENCRYPTION_KEYS` separately from the database backups.** Without it every stored document is unreadable. In development, when no key is set, a key derived from `SECRET_KEY` is used. Documents stored that way become unreadable after you switch to real keys, unless you keep the derived key in the list and rotate.

## Quick start (local development)

### 1. Backend

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate          # macOS/Linux: source .venv/bin/activate
pip install -r requirements-dev.txt
copy .env.example .env          # macOS/Linux: cp .env.example .env
alembic upgrade head
python seed.py                  # optional demo data
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

- Swagger UI: http://localhost:8000/docs (ReDoc at `/redoc`)
- Tests: `pytest`
- Uploaded documents go to `backend/storage/documents` (git-ignored).

### 2. Web

```bash
cd web
npm install
copy .env.example .env          # VITE_API_URL=http://localhost:8000/api/v1
npm run dev                     # http://localhost:5173
```

### 3. Mobile

```bash
cd mobile
npm install
npx expo start
```

Scan the QR code with Expo Go, or press `a` / `i` for an emulator. In development the app calls the API on the same machine as the Expo dev server (port 8000). To point it elsewhere, set `EXPO_PUBLIC_API_URL` (see `mobile/.env.example`; Android emulator: `http://10.0.2.2:8000/api/v1`).

### Demo accounts (after `python seed.py`)

| Role | Login | Password |
| --- | --- | --- |
| Admin | admin@pgms.com | Admin@123 |
| Manager (Sunrise Residency) | manager.sun@pgms.com | Manager@123 |
| Tenant | 9800000001 | 9800000001 |
| Pending applicants (to try approval) | tanvi.k, mohit_b | Welcome@123 |

Tenants onboarded by staff sign in with their phone number. If no password is set during onboarding, the password defaults to the phone number.

## Production deployment (Docker)

Requirements: a Linux server with Docker Engine and Compose v2.24+, a domain name whose DNS A record points at the server, and ports 80 and 443 open.

```bash
git clone <your repo> pg-management && cd pg-management
cp .env.example .env
./deploy/generate-env-secrets.sh      # paste the output into .env, replacing the placeholders
nano .env                             # DOMAIN, ACME_EMAIL, CORS_ORIGINS, FIRST_ADMIN_EMAIL
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

- Caddy obtains and renews a Let's Encrypt certificate for `DOMAIN` and proxies to the web container. nginx there serves the SPA (with security headers/CSP) and proxies `/api`, `/docs`, `/health` to the API. The API and database aren't exposed publicly.
- The backend runs `alembic upgrade head` on every start, then 4 gunicorn/uvicorn workers (`WEB_CONCURRENCY`). Set `SEED_DEMO_DATA=true` once if you want demo data (not recommended on a real install).
- With `ENVIRONMENT=production` (the compose default) the API refuses to start with the default `SECRET_KEY`, without `DOCUMENT_ENCRYPTION_KEYS`, or with `STORAGE_BACKEND=s3` and no bucket. It also sends HSTS and warns in the logs about the default admin password and plain-HTTP CORS origins.
- Sign in as the admin, change the password (Profile), create branches, rooms and managers.
- Without a domain (LAN/testing): `docker compose up -d --build`, then open `http://<server>:8080`.

Operations:

```bash
docker compose logs -f backend                                  # JSON logs, X-Request-ID per request
./deploy/backup.sh                                              # pg_dump + encrypted document volume -> ./backups
docker compose exec backend python -m app.cli purge-documents   # any CLI command
git pull && docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build   # upgrade
```

Schedule `deploy/backup.sh` with cron (e.g. `0 2 * * * cd /opt/pg-management && ./deploy/backup.sh`) and copy `./backups` off the server. To keep documents in S3 (or Cloudflare R2, MinIO, …) instead of the Docker volume, set `STORAGE_BACKEND=s3` and the `S3_*` variables.

Login and sign-up are rate limited per client IP, per worker process. For stricter limits, add rate limiting at the proxy too.

## Mobile app release (EAS)

1. `npm install -g eas-cli`, `eas login`, then in `mobile/` run `eas init` and copy the project ID into `EAS_PROJECT_ID` in `mobile/eas.json`. Also set `APP_IDENTIFIER` (your reverse-domain bundle ID, e.g. `com.yourcompany.pgmanager`) and `EXPO_PUBLIC_API_URL` (`https://<DOMAIN>/api/v1`) there.
2. App configuration lives in `mobile/app.config.js` and reads those variables (`APP_NAME`, `APP_IDENTIFIER`, `EAS_PROJECT_ID`, `EXPO_OWNER`, `GOOGLE_SERVICES_JSON`).
3. Test build: `eas build --profile preview --platform android` (installable APK).
4. Store builds: `eas build --profile production --platform all`, then `eas submit --platform android` / `eas submit --platform ios`.
5. Push notifications: Android needs FCM credentials (`eas credentials`, plus `google-services.json` via `GOOGLE_SERVICES_JSON`); iOS push keys are set up by EAS during the build.
6. JavaScript-only fixes ship over the air with `eas update --channel production`. Changes to native modules or `version` need a new build (`runtimeVersion` follows the app version).

The app asks for camera/photo access only when a tenant uploads an ID document. Declare this in the store privacy forms (identity documents, collected for tenant verification, encrypted in transit and at rest).

## Configuration

All backend settings are environment variables (see `backend/.env.example` and the root `.env.example` for Docker):

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | `sqlite:///./pg_management.db` or `postgresql+psycopg://user:pass@host/db` (`postgres://` URLs are normalized) |
| `SECRET_KEY`, `ACCESS_TOKEN_EXPIRE_MINUTES`, `REFRESH_TOKEN_EXPIRE_DAYS` | JWT signing and lifetimes |
| `CORS_ORIGINS` | Comma-separated allowed origins |
| `LOG_LEVEL`, `LOG_JSON` | Logging verbosity and structured JSON logs |
| `FIRST_ADMIN_*` | Admin account created on first startup |
| `PUSH_NOTIFICATIONS_ENABLED`, `EXPO_PUSH_URL` | Expo push delivery |
| `DEFAULT_RENT_DUE_DAY` | Default invoice due day |
| `SIGNUP_ENABLED`, `AUTH_RATE_LIMIT_PER_MINUTE`, `SIGNUP_RATE_LIMIT_PER_HOUR` | Self sign-up and brute-force protection (0 disables a limit) |
| `DOCUMENT_ENCRYPTION_KEYS` | Comma-separated Fernet keys; first encrypts, all decrypt |
| `STORAGE_BACKEND`, `STORAGE_DIR`, `S3_*` | Where encrypted documents are stored (`local` or `s3`) |
| `MAX_UPLOAD_MB`, `MAX_DOCUMENTS_PER_USER` | Upload limits |
| `DOCUMENT_RETENTION_DAYS`, `DOCUMENT_PURGE_INTERVAL_HOURS` | Retention after check-out and how often the purge job runs (0 disables it) |

## Architecture notes

- **API layout**: `app/api/routes/*` (HTTP), `app/services/*` (business rules: billing, tenants, registrations, documents, storage, analytics, notifications), `app/models/*` (SQLAlchemy 2.0 typed models), `app/schemas/*` (Pydantic v2).
- **Auth**: short-lived access token + refresh token (JWT). The web and mobile clients refresh automatically on 401. `/auth/token` supports the OAuth2 password flow for Swagger's **Authorize** button.
- **Money**: stored as `NUMERIC(12,2)`, computed with `Decimal`, serialized as numbers.
- **Datetimes**: stored in UTC and always returned timezone-aware, including on SQLite.
- **Errors**: consistent `{"detail": "...", "code": "..."}` JSON. Unhandled errors are logged with a request ID (the `X-Request-ID` response header).
- **Migrations**: `alembic revision --autogenerate -m "message"` then `alembic upgrade head`. SQLite uses batch mode automatically.
- **Background jobs**: the document retention job runs inside the API process. A PostgreSQL advisory lock ensures only one worker runs it (and the first-admin bootstrap) at a time.
- **Push notifications**: devices register Expo push tokens via `POST /auth/push-token`. Events (invoice generated, payment received, complaint raised/updated, notice published, application submitted/reviewed) create in-app notifications and are sent to Expo as background tasks.

## Billing rules

### Electricity (meters)

Each physical meter gets **one reading per usage month** on **Electricity**:

| Meter type | Who pays |
| --- | --- |
| **Room or hall** | That room’s current occupants only (one reading per room/hall). Attached bathroom = same room meter. |
| **Shared bathroom** | Everyone in the **linked bedroom + hall** (link on Rooms & beds). Other rooms are not included. |

Example (first floor: rooms 1–3, hall, five meters): record room meters for 1, 2, 3, and hall; record one **shared bathroom** meter for the room+hall pair that shares a bath. Room 2 and 3 with attached baths use only their own room meter.

Meter readings for month **M** are charged on **month M+1** rent invoices. If readings are late, use **Recalculate** on the invoice.

### Rent invoices

1. After meters for the previous month are recorded, **generate monthly invoices** per branch. Each tenant gets: full month rent + previous month electricity share(s) + parking + other charges − discount.
2. Record full or partial payments. Status moves `pending → partially_paid → paid`; unpaid past due date becomes `overdue`.
3. Re-run **Generate** for the same month only **recalculates** existing invoices (it does not create duplicates).
