# Check-In Application

This repository contains a full-stack visitor and lead check-in system.

For a guided tour of the code, end-to-end request flows, data model, permissions, and change checklist, see the [Architecture and code-reading guide](docs/ARCHITECTURE.md).

- **Web application:** React 19 + TypeScript + Vite
- **API:** FastAPI + SQLAlchemy
- **Database:** SQLite by default, PostgreSQL-compatible through `DATABASE_URL`
- **Dependency management:** UV for Python and npm workspaces for JavaScript
- **Authentication:** HTTP-only session cookie + CSRF token
- **Deployment target:** Vercel/static web hosting and a Python API platform

## What the application does

The application records visitors, enquiries, and sales leads for multiple brands and sub-brands.

It supports:

- Public visitor check-in without login
- Staff-assisted lead registration
- Automatic or manual manager assignment
- Duplicate and repeated visit detection
- Lead details, visits, photos, and file attachments
- Lead import from CSV/XLSX
- Dashboards and reports
- Events and event-related check-ins
- Notifications and optional web push
- Role-based access control and audit logs
- Brand plans and usage limits

## Repository layout

```text
check-in/
├── apps/
│   ├── api/                    Python/FastAPI backend
│   │   ├── app/
│   │   │   ├── api/            Main API router
│   │   │   ├── core/           Config, database, auth, security, logging
│   │   │   ├── modules/        Business modules
│   │   │   └── common/         Shared response and pagination models
│   │   ├── migrations/         Alembic database migrations
│   │   ├── scripts/            Setup and administrative tools
│   │   └── tests/              Pytest test suite
│   └── web/                    React/TypeScript frontend
│       ├── public/             PWA icons and static assets
│       └── src/
│           ├── app/            Browser routes
│           ├── components/     Reusable UI components
│           ├── features/       Auth, dashboard, leads, reports, etc.
│           ├── lib/            API and shared utilities
│           └── types/          Frontend TypeScript types
├── package.json                Root npm workspace scripts
├── package-lock.json
└── README.md
```

## Architecture

```text
Browser / PWA
    │
    │ HTTP, cookies, X-CSRF-Token
    ▼
React SPA
  - React Router
  - AuthProvider
  - TanStack Query
  - Axios
    │
    │ GET /api/v1/*
    │ POST /api/v1/*
    │ PATCH /api/v1/*
    │ DELETE /api/v1/*
    ▼
FastAPI
  app/main.py
    │
    ├── CORS middleware
    ├── API router
    ├── exception handlers
    ├── authentication dependencies
    └── module routers
    │
    ▼
Services and repositories
  - Business rules
  - Assignment logic
  - Duplicate detection
  - Data filtering and pagination
    │
    ▼
SQLAlchemy
    │
    ▼
SQLite or PostgreSQL
```

## End-to-end request flow

### Public check-in

1. A visitor opens `/check-in`.
2. The frontend loads the active public brands and sub-brands.
3. The visitor submits the form through `POST /api/v1/leads`.
4. The API reads an `Idempotency-Key` header.
5. The API checks public rate limiting and the duplicate-check-in window.
6. The API finds the selected sub-brand and validates its status.
7. A manager is selected automatically or manually.
8. The lead/check-in is saved and optionally an in-app/push notification is sent.
9. The API returns `{ success: true, data: ... }`.
10. The frontend displays the confirmation result.

### Authenticated staff check-in

1. A signed-in user opens `/check-ins/new`.
2. The frontend includes the HTTP-only session cookie automatically.
3. The frontend sends `X-CSRF-Token` for POST/PATCH/DELETE requests.
4. The API dependency reads the session from `AuthSession`.
5. The API verifies that the session exists, is unexpired, belongs to an active user, and matches the CSRF token.
6. The API applies the user's role and data scope.
7. The lead is created by `POST /api/v1/leads/staff`.
8. The registered lead records the staff member who created it.

### Login and session restore

1. `POST /api/v1/auth/login` validates the email and password.
2. Password verification uses Argon2.
3. The API creates a random session token and random CSRF token.
4. It stores only a SHA-256 hash of the session token in the database.
5. The browser receives the real session token in an HTTP-only cookie.
6. The response also supplies the CSRF token.
7. On a later page load, the frontend calls `GET /api/v1/auth/me`.
8. The API joins `AuthSession` to `User`, validates expiry and active status, and returns the session.

The JavaScript cannot read or modify the HTTP-only session cookie. The frontend stores only the CSRF token in memory and a small local hint to decide whether session restoration is worthwhile.

### Reading scoped data

1. The route receives `CurrentUser`.
2. A service or repository calls helpers from `app/core/access.py`.
3. SQLAlchemy adds ownership and role filters to the query.
4. The database returns only records in the user's scope.
5. The API returns a wrapped response or pagination object.

The frontend role check improves navigation, while the backend role and row scopes are the real security boundary.

## Roles

The role hierarchy is:

```text
super_admin
  > admin
    > sub_brand_admin
      > manager
```

| Role | Scope |
|---|---|
| `super_admin` | Platform-wide access |
| `admin` | One or more assigned brands |
| `sub_brand_admin` | Assigned sub-brands within a brand |
| `manager` | One assigned sub-brand |

- Super admins can manage brands and platform-wide configuration.
- Admins manage their assigned brands, sub-brands, and teams.
- Sub-brand admins manage sub-brands and managers.
- Managers handle leads assigned to them.

## Backend structure

### Application entry point

`apps/api/app/main.py`:

- Creates the FastAPI application
- Loads settings
- Configures JSON logging
- Adds CORS middleware
- Registers exception handlers
- Includes all module routers
- Provides `/health/live` and `/health/ready`

`apps/api/index.py` exposes the FastAPI app for Vercel.

### Shared core modules

| Module | Responsibility |
|---|---|
| `core/config.py` | Environment variables and validated Pydantic settings |
| `core/database.py` | SQLAlchemy engine, sessions, SQLite setup |
| `core/permissions.py` | Session authentication, CSRF, role dependencies |
| `core/access.py` | SQLAlchemy row-level scope filters |
| `core/security.py` | Password and token hashing |
| `core/exceptions.py` | Application errors and JSON error responses |
| `core/rate_limit.py` | In-process sliding-window limiting |
| `core/logging.py` | JSON log formatting |

### Business modules

| Module | Responsibility |
|---|---|
| `auth` | Login, logout, profile, password changes |
| `users` | Staff and role management |
| `brands` | Brands, status, plans, and limits |
| `sub_brands` | Sub-brands, locations, assignments |
| `leads` | Visitor registration, lead history, visits, files, imports |
| `dashboard` | Summary metrics |
| `reports` | Export/report generation |
| `events` | Event setup and event check-ins |
| `search` | Cross-module search |
| `notifications` | Notification feed and web push |
| `audit` | Security and administrative audit events |

## API routes

All module routes are below the `/api/v1` prefix.

| Area | Main endpoints |
|---|---|
| Health | `GET /health/live`, `GET /health/ready` |
| Auth | `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`, `GET /api/v1/auth/me`, `PATCH /api/v1/auth/me`, `POST /api/v1/auth/change-password` |
| Public sub-brands | `GET /api/v1/public/sub-brands`, `GET /api/v1/public/sub-brands/{id}/assignee` |
| Brands | `/api/v1/brands` |
| Sub-brands | `/api/v1/sub-brands` |
| Users | `/api/v1/users` |
| Leads/check-ins | `/api/v1/leads` |
| Dashboard | `/api/v1/dashboard/summary` |
| Reports | `/api/v1/reports/leads/export` |
| Events | `/api/v1/events` |
| Search | `/api/v1/search` |
| Notifications | `/api/v1/notifications` |
| Audit | `/api/v1/audit` |

API documentation is available at `/api/docs` and the OpenAPI schema at `/api/openapi.json` outside production unless explicitly enabled.

### Important lead endpoints

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/v1/leads` | Public visitor check-in |
| `POST` | `/api/v1/leads/staff` | Staff-assisted check-in |
| `POST` | `/api/v1/leads/assignment-preview` | Preview the assigned manager |
| `POST` | `/api/v1/leads/import` | Dry-run or import CSV/XLSX |
| `GET` | `/api/v1/leads` | Paginated and filtered lead list |
| `GET` | `/api/v1/leads/{lead_id}` | Lead details |
| `PATCH` | `/api/v1/leads/{lead_id}` | Update lead details |
| `PATCH` | `/api/v1/leads/{lead_id}/assignee` | Reassign lead |
| `GET/POST` | `/api/v1/leads/{lead_id}/visits` | List or record visits |
| `GET/POST/DELETE` | `/api/v1/leads/{lead_id}/files` | List, upload, or delete files |

Mutating public check-in requests use an `Idempotency-Key` header. The API returns the previous identical result if the same key is replayed.

## API response format

Successful responses use:

```json
{
  "success": true,
  "message": "Optional message",
  "data": {}
}
```

Errors use:

```json
{
  "success": false,
  "error": {
    "code": "not_found",
    "message": "Lead not found",
    "details": null
  }
}
```

Examples of error classes:

- `400 bad_request`
- `401 unauthenticated`
- `403 forbidden`
- `404 not_found`
- `409 conflict`
- `422 business_rule_violation`
- `429 rate_limited`
- `500 internal_error`

## Frontend structure

The frontend uses React Router, TanStack Query, Axios, Zod, React Hook Form, and Tailwind CSS.

The Axios client in `apps/web/src/lib/api.ts`:

- Uses `/api/v1` as the API base
- Sends cookies with `withCredentials`
- Adds `X-CSRF-Token` to mutating requests
- Converts API errors to `ApiError`
- Dispatches a plan-limit event when a brand reaches a plan limit

Important frontend routes:

| Route | Purpose |
|---|---|
| `/check-in` | Public visitor check-in |
| `/login` | Sign-in |
| `/dashboard` | Dashboard summary |
| `/check-ins` | Lead/check-in history |
| `/check-ins/new` | Staff-assisted check-in |
| `/events` | Event management |
| `/brands` | Super-admin brand management |
| `/sub-brands` | Admin sub-brand management |
| `/team` | Team management |
| `/audit` | Audit logs |
| `/profile` | Current user profile |
| `/brand-settings` | Brand settings |
| `/sub-brand-settings` | Sub-brand settings |
| `/guide` | In-app help |

Routes also have frontend role guards. The backend dependencies perform the authoritative authorization checks.

## Database

SQLAlchemy uses the `DATABASE_URL` setting. SQLite is used by default:

```text
sqlite:///./check-in.sqlite3
```

The database setup:

- Creates SQLAlchemy engines and sessions in `core/database.py`
- Uses `Base` as the declarative model base
- Enables SQLite foreign keys
- Provides `get_db()` for one session per request
- Uses Alembic migrations in `apps/api/migrations/`

Database models include users, roles, auth sessions, brands, sub-brands, locations, leads, lead phones, lead visits, lead files, lead photos, events, notifications, push subscriptions, and audit logs.

## Configuration

Run from the repository root and copy `.env.example` to `.env` in `apps/api` or configure platform environment variables.

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | SQLAlchemy database URL |
| `SECRET_KEY` | Required secret, minimum 32 characters |
| `ENVIRONMENT` | `development`, `production`, or `test` |
| `COOKIE_SECURE` | Use secure/cross-site session cookies |
| `CORS_ORIGINS` | Allowed frontend origins |
| `SESSION_TTL_MINUTES` | Session lifetime |
| `DEFAULT_PHONE_REGION` | Default phone region, for example `IN` |
| `APP_TIMEZONE` | Dashboard timezone |
| `DUPLICATE_CHECKIN_WINDOW_MINUTES` | Repeated check-in window |
| `LOGIN_RATE_LIMIT_ATTEMPTS` | Login attempt limit |
| `LOGIN_RATE_LIMIT_WINDOW_SECONDS` | Login limit window |
| `PUBLIC_LEAD_RATE_LIMIT_PER_MINUTE` | Public check-in limit |
| `VAPID_PUBLIC_KEY` | Optional web-push public key |
| `VAPID_PRIVATE_KEY` | Optional web-push private key |
| `VAPID_SUBJECT` | Web-push contact subject |
| `SALES_EMAIL` | Contact-sales destination for plan limits |

Pydantic loads values from `.env` and the process environment. Never commit `.env` or real secrets.

## Local development

Requirements:

- Node.js and npm
- Python 3.12 or newer
- UV

Install dependencies:

```powershell
npm install
cd apps/api
uv sync
```

Start the complete application:

```powershell
npm run dev
```

This starts:

- API at `http://localhost:8000`
- Web app at the Vite URL, normally `http://localhost:5173`

The Vite server proxies `/api` requests to port `8000`.

Run only the API:

```powershell
npm run dev:api
```

Run only the web app:

```powershell
npm run dev:web
```

## Database migrations

Run migrations from the API directory:

```powershell
cd apps/api
uv run alembic upgrade head
```

Create a migration after changing SQLAlchemy models:

```powershell
uv run alembic revision --autogenerate -m "describe the change"
```

The migration environment imports all models so Alembic can discover the complete metadata.

## Tests and quality checks

Run all workspace tests:

```powershell
npm test
```

Run API tests only:

```powershell
npm run test --workspace @check-in/api
```

Run API lint:

```powershell
npm run lint --workspace @check-in/api
```

Run web tests and lint:

```powershell
npm run test --workspace @check-in/web
npm run lint --workspace @check-in/web
```

Build the web application:

```powershell
npm run build
```

## Dependency management

Python dependencies are declared in `apps/api/pyproject.toml`.

- `uv.lock` contains exact resolved versions.
- `requirements.txt` is an exported production dependency list.
- Development dependencies belong in the `dependency-groups.dev` section.

After changing dependencies:

```powershell
cd apps/api
uv add fastapi
uv lock
uv export --no-dev --no-hashes -o requirements.txt
```

Do not maintain `requirements.txt` manually. Treat `pyproject.toml` and `uv.lock` as the source of truth.

## Security model

- Passwords are hashed with Argon2.
- Session IDs are random and stored only as hashes.
- Session cookies are `HTTPOnly`.
- Cross-origin cookies use `Secure` and `SameSite=None` in production.
- Mutating requests require a CSRF token.
- Public check-ins use rate limiting and idempotency.
- API data access uses role filters and row-level scope filters.
- Uploaded files have size and content restrictions.
- API responses use centralized structured error handling.
- The frontend role guards are convenience features, not authorization boundaries.

## Health checks

- `GET /health/live` reports that the process is running.
- `GET /health/ready` attempts `SELECT 1` against the database.

The readiness endpoint returns HTTP `503` with `db_unavailable` if the database cannot be reached.
