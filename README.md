# Check-in

Visitor check-in and lead-management application for reception teams. The project is a
JavaScript/Python monorepo: a React progressive web app talks to a FastAPI service, which
stores application data in SQLite.

## Contents

- [What the application does](#what-the-application-does)
- [Architecture](#architecture)
- [Repository map](#repository-map)
- [Main workflows](#main-workflows)
- [API overview](#api-overview)
- [Roles and access control](#roles-and-access-control)
- [Database architecture](#database-architecture)
- [Database and migrations](#database-and-migrations)
- [Local development](#local-development)
- [Testing and linting](#testing-and-linting)
- [Configuration](#configuration)
- [Deployment and operations](#deployment-and-operations)

## What the application does

- Offers a public visitor check-in form and authenticated staff check-in.
- Assigns check-ins to a sales manager and lets staff manage the follow-up.
- Organizes users and data by brand and sub-brand.
- Tracks repeat visits, events, notes, attachments, and reporting data.
- Sends in-app notifications and, when configured, browser push notifications.
- Provides dashboards, search, CSV/XLSX import, exports, and an audit log.
- Can be installed as a progressive web app (PWA). API requests are network-only; the app
  shell being installable does not mean check-ins can be submitted offline.

## Architecture

```text
Browser / installed PWA
  React routes and feature pages
        |
        | Axios, /api/v1/*, cookie credentials + CSRF header
        v
FastAPI application (apps/api)
  routers -> validation / authorization -> domain services
        |                                |
        |                                +-> audit and notifications
        v
  SQLAlchemy models and sessions
        |
        v
  SQLite database file on persistent storage
```

### Request flow

1. The browser renders a page from `apps/web/src`. The route table applies login and
   minimum-role guards for protected pages.
2. Feature pages call the shared Axios client in `apps/web/src/lib/api.ts`. In development,
   Vite proxies `/api` to the API server on port 8000.
3. FastAPI mounts domain routers under `/api/v1`. Pydantic request schemas validate input;
   authentication and role dependencies identify the user; service functions enforce
   business rules and row-level access.
4. Services use one SQLAlchemy session per request. A successful write commits its changes.
   Errors are returned using the common error envelope.
5. Successful JSON responses use a common `{ "success": true, "data": ... }` envelope.
   File downloads, photos, and exports may return raw response bodies instead.

### API call architecture

```mermaid
flowchart LR
  subgraph Browser["Browser / PWA"]
    Page["React feature page"]
    Client["Axios client<br/>/api/v1 + credentials"]
    Page --> Client
  end

  Proxy["Vite proxy in development<br/>or web-host rewrite"]

  subgraph API["FastAPI application"]
    Main["main.py<br/>middleware + errors"]
    Routes["api/router.py<br/>mounts /api/v1"]
    Feature["Feature router<br/>request / response schemas"]
    Gate{"Endpoint requires<br/>a session?"}
    Guard["Session + CSRF check<br/>role gate + row scope"]
    Service["Domain service<br/>and query helpers"]
    Main --> Routes --> Feature --> Gate
    Gate -->|yes| Guard --> Service
    Gate -->|public endpoint| Service
  end

  Session["SQLAlchemy request session"]
  Database[("SQLite database")]
  Audit["Audit service<br/>selected actions only"]
  Notifications["Notification service<br/>after business commit"]
  Push["Optional web push"]

  Client --> Proxy --> Main
  Service --> Session --> Database
  Service -.->|same transaction| Audit
  Audit --> Session
  Service -.->|best effort| Notifications
  Notifications --> Session
  Notifications -.->|when configured| Push
  Database --> Session --> Service
  Service --> Feature
  Feature --> Main
  Main --> Client
```

For a protected write, FastAPI validates the request and its dependencies, including the
session, CSRF token, and endpoint's minimum role. The service then checks access to the
specific brand, sub-brand, or record. These checks are enforced by the API; the frontend
route guard is for user experience and is not the security boundary. A route without an
authentication dependency, such as public check-in, skips the session and role checks but
still runs its own validation, rate limit, and business rules.

### Backend layers

- **Routers** define HTTP paths, request parameters, status codes, and API response models.
- **Schemas** validate inputs and define outputs. They are Pydantic models.
- **Services** implement domain behavior, authorization checks that depend on data, database
  writes, and transaction boundaries.
- **Repositories/helpers** contain reusable queries and focused logic, such as lead search,
  lead assignment, and import parsing.
- **SQLAlchemy models** define persisted entities and relationships.
- **Core** contains database/session setup, settings, authentication, role checks, access
  scoping, errors, logging, and rate limiting.

Audit logging is an explicit service call, not a global database hook. A service adds an
`AuditLog` row to the same session as the business change and commits both together. Only
actions that call the audit service are recorded.

## Repository map

```text
apps/
  api/
    app/
      api/router.py              Mounts all API modules under /api/v1
      core/                      Configuration, database, security, access and errors
      common/                    Shared response and pagination models
      modules/
        auth/                    Login, logout, session and profile endpoints
        users/                   User management and role definitions
        brands/                  Brand management and plan limits
        sub_brands/              Sub-brands, locations and assignment
        leads/                   Check-ins, search, assignment, visits and files
        events/                  Event management
        dashboard/               Dashboard summaries
        reports/                 Lead exports
        search/                  Cross-entity search
        notifications/           In-app and web-push notifications
        audit/                   Audit records and display descriptions
      main.py                    FastAPI app, middleware, health and docs
    migrations/                  Alembic configuration and migration history
    tests/                       API and database tests
    scripts/                     Supporting API scripts
  web/
    src/
      app/router.tsx             Browser routes and page-level guards
      features/                  Product pages grouped by feature
      components/                Shared layout and UI components
      lib/api.ts                 Shared HTTP client and error handling
      features/auth/AuthContext.tsx
                                  Browser authentication state
      types/api.ts               Shared frontend API types
    public/                      Static assets, PWA manifest assets and service-worker helpers
package.json                     Workspace scripts for both apps
```

For a specific API, start at `apps/api/app/modules/<feature>/router.py`, then follow its
schema and service. `apps/api/app/api/router.py` assembles those routers; `apps/api/app/main.py`
creates the application. On the web side, start with the corresponding page under
`apps/web/src/features/` and the API client in `apps/web/src/lib/api.ts`.

## Main workflows

### Visitor check-in

1. The public form loads usable sub-brands and their active locations from the public
   sub-brand routes.
2. The browser submits the visitor details to `POST /api/v1/leads` with an
   `Idempotency-Key` header. This endpoint does not require a login.
3. The API rate-limits public submissions, checks that the sub-brand is active, and applies
   duplicate protection. A matching phone or, when supplied, matching email at the same
   sub-brand within the configured time window returns the earlier check-in rather than
   creating a second one.
4. The assignment service prefers the previous manager for a returning customer when
   eligible; otherwise it assigns among eligible managers using active workload and a
   rotating tie-breaker. Staff can choose a manager through the staff workflow.
5. The check-in, idempotency record, and audit entry are committed together. Notifications
   are then delivered best-effort: notification delivery must not undo the saved check-in.

The default duplicate window is 15 minutes. Public check-in rate limiting and login
rate limiting are in-process, so the intended API deployment is a single process.

```mermaid
sequenceDiagram
  actor Visitor
  participant Web as React check-in form
  participant API as FastAPI /leads
  participant Service as Lead service
  participant DB as SQLite
  participant Notify as Notification service
  participant Team as Team push device

  Visitor->>Web: Open check-in page
  Web->>API: GET /api/v1/public/sub-brands
  API->>DB: Load active sub-brands and locations
  DB-->>API: Options
  API-->>Web: 200 { success, data }
  Visitor->>Web: Enter details and submit
  Web->>API: POST /api/v1/leads + Idempotency-Key
  API->>API: Validate and apply public rate limit
  API->>Service: Create check-in
  Service->>DB: Check idempotency and recent duplicate
  alt Retry or duplicate within configured window
    DB-->>Service: Existing check-in
    Service-->>API: Existing result; no second check-in
    API-->>Web: 200 { success, data }
  else New check-in
    Service->>DB: Validate sub-brand and choose manager
    Service->>DB: Insert lead + idempotency key + audit row
    Service->>DB: Commit business change and audit together
    Service->>Notify: Deliver notifications after commit
    Notify->>DB: Save in-app notification(s)
    opt Web push configured
      Notify-->>Team: Best-effort web push
    end
    Service-->>API: Created check-in
    API-->>Web: 201 { success, data }
  end
```

The optional push message goes to subscribed team devices.

### Staff check-in and lead management

Signed-in staff use `POST /api/v1/leads/staff` to record a check-in or phone enquiry. The
staff version records the authenticated creator and supports additional staff-only input,
including manager selection. Authorized users can then search, view, update, reassign,
record visits, and upload or download files.

Lead list and detail queries apply the caller's row-level scope; knowing a UUID does not
grant access to that record.

### Sign-in and authenticated requests

1. `POST /api/v1/auth/login` verifies the password and creates a server-side session.
2. The API sends the session token in an `HttpOnly` cookie. The database stores a hash of the
   token, not the raw cookie value. Passwords are hashed with Argon2.
3. The response includes a CSRF token. The frontend keeps it in memory and sends it as
   `X-CSRF-Token` on state-changing requests. The browser sends the cookie with API requests.
4. On page reload, the frontend calls `GET /api/v1/auth/me` to restore the session.
5. Logout deletes the session and expires the cookie. Password changes invalidate the
   user's other sessions.

```mermaid
sequenceDiagram
  actor User
  participant Web as React app / Axios
  participant API as FastAPI auth routes
  participant Auth as Auth service
  participant DB as SQLite

  User->>Web: Submit email and password
  Web->>API: POST /api/v1/auth/login
  API->>Auth: Verify credentials and rate limit
  Auth->>DB: Load user; create session and audit row
  Auth->>DB: Commit session and successful-login audit
  API-->>Web: 200 + HttpOnly session cookie + CSRF token
  Web->>Web: Keep CSRF token in memory
  User->>Web: Perform protected action
  Web->>API: API request + cookie; CSRF header on non-GET
  API->>DB: Hash cookie token; validate session, expiry, user status
  API->>API: Validate CSRF on non-GET; apply role and row-scope checks
  API->>DB: Run authorized operation
  DB-->>API: Result
  API-->>Web: Standard success or error response
```

### Notifications

A saved check-in creates in-app notifications for the assigned manager, sub-brand owner,
and brand admins, except the person who submitted it. Browser push is optional and requires
VAPID configuration. Without it, the in-app notification bell still works. Push delivery
is best-effort.

### Audit log

Selected service actions explicitly call `audit.record()`. The helper does not commit;
the business operation and audit entry share a transaction. The admin audit endpoint
applies role and brand scoping, then resolves display labels and current entity names for
the UI. Failed logins and actions without an audit call are not automatically captured.

## API overview

All application API routes start with `/api/v1`. In development, open
[Swagger UI](http://127.0.0.1:8000/api/docs) for the complete, generated API reference.
The OpenAPI JSON is at `/api/openapi.json`. Documentation is enabled by default outside
production and disabled by default in production.

| Route group | Prefix | Purpose |
| --- | --- | --- |
| Authentication | `/auth` | Login, logout, current session, profile and password |
| Users | `/users` | User listing, creation, updates and status |
| Brands | `/brands` | Brand settings, status and plan limits |
| Sub-brands | `/sub-brands` | Sub-brand settings, locations, team and assignment |
| Public sub-brands | `/public/sub-brands` | Active check-in options and public assignment preview |
| Leads / check-ins | `/leads` | Public and staff check-in, search, imports, visits and files |
| Reports | `/reports` | Lead exports |
| Dashboard | `/dashboard` | Dashboard summary |
| Audit | `/audit-logs` | Permission-scoped audit log |
| Search | `/search` | Cross-entity search |
| Notifications | `/notifications` | In-app notifications and push subscriptions |
| Events | `/events` | Event management |

Some useful endpoints:

```text
GET    /health/live
GET    /health/ready
POST   /api/v1/auth/login
GET    /api/v1/auth/me
GET    /api/v1/public/sub-brands
POST   /api/v1/leads
POST   /api/v1/leads/staff
GET    /api/v1/leads
GET    /api/v1/audit-logs
GET    /api/v1/dashboard/summary
```

`/health/live` checks that the API process responds. `/health/ready` also checks the
database connection and returns HTTP 503 when the database is unavailable.

Successful JSON response:

```json
{
  "success": true,
  "data": {}
}
```

Error response:

```json
{
  "success": false,
  "error": {
    "code": "validation_error",
    "message": "Request validation failed",
    "details": []
  }
}
```

The `details` field may contain field-level validation errors or other useful error
context. Common error codes include `unauthenticated`, `forbidden`, `not_found`,
`conflict`, `business_rule_violation`, `validation_error`, `rate_limited`, and
`plan_limit`.

## Roles and access control

The role hierarchy is:

1. **`super_admin`** — platform-wide access.
2. **`admin`** — manages one or more assigned brands.
3. **`sub_brand_admin`** — owns and manages assigned sub-brands and their team.
4. **`manager`** — handles check-ins assigned to their sub-brand.

Role checks and data scoping are separate. A role check establishes the user's tier; the
backend also filters records to the brands or sub-brands the user may access. These rules
are centralized in `apps/api/app/core/permissions.py` and
`apps/api/app/core/access.py`, and are enforced in backend requests even when the frontend
also hides a page or action.

Unauthenticated access is limited to the public check-in experience and public sub-brand
options. The exact allowed operations are defined by each router and service.

## Database architecture

The schema is managed with SQLAlchemy models. `apps/api/app/models.py` imports every model
so Alembic and the test suite see the complete metadata. The diagram shows the main tables,
their foreign-key relationships, and the supporting tables used by the application.

```mermaid
erDiagram
  BRANDS {
    uuid id PK
    string name
  }
  BRAND_ADMINS {
    uuid brand_id PK
    uuid user_id PK
  }
  USERS {
    uuid id PK
    string email UK
    string role
    uuid brand_id FK
    uuid sub_brand_id FK
  }
  SUB_BRANDS {
    uuid id PK
    uuid brand_id FK
    uuid assigned_user_id FK
    uuid last_assigned_user_id FK
  }
  SUB_BRAND_LOCATIONS {
    uuid id PK
    uuid sub_brand_id FK
  }
  EVENTS {
    uuid id PK
    uuid brand_id FK
    uuid sub_brand_id FK
    uuid created_by FK
  }
  LEAD_PHOTOS {
    uuid id PK
  }
  LEADS {
    uuid id PK
    uuid brand_id FK
    uuid sub_brand_id FK
    uuid assigned_user_id FK
    uuid created_by FK
    uuid attended_by_id FK
    uuid event_id FK
    uuid photo_id FK
  }
  LEAD_PHONES {
    uuid id PK
    uuid lead_id FK
  }
  LEAD_VISITS {
    uuid id PK
    uuid lead_id FK
    uuid attended_by_id FK
    uuid recorded_by_id FK
  }
  LEAD_FILES {
    uuid id PK
    uuid lead_id FK
    uuid uploaded_by FK
  }
  IDEMPOTENCY_KEYS {
    uuid id PK
    string key UK
    uuid lead_id FK
  }
  AUTH_SESSIONS {
    uuid id PK
    uuid user_id FK
    string token_hash UK
  }
  NOTIFICATIONS {
    uuid id PK
    uuid user_id FK
    uuid lead_id FK
  }
  PUSH_SUBSCRIPTIONS {
    uuid id PK
    uuid user_id FK
    string endpoint UK
  }
  AUDIT_LOGS {
    uuid id PK
    uuid user_id FK
    string entity_type
    uuid entity_id
  }

  BRANDS ||--o{ SUB_BRANDS : contains
  BRANDS ||--o{ EVENTS : scopes
  BRANDS ||--o{ LEADS : scopes
  BRANDS o|--o{ USERS : direct_brand
  BRANDS ||--o{ BRAND_ADMINS : admin_link
  USERS ||--o{ BRAND_ADMINS : admin_link
  USERS ||--o{ SUB_BRANDS : owns
  USERS o|--o{ SUB_BRANDS : assignment_cursor
  SUB_BRANDS o|--o{ USERS : manager_membership
  SUB_BRANDS ||--o{ SUB_BRAND_LOCATIONS : has_locations
  SUB_BRANDS ||--o{ EVENTS : has_events
  SUB_BRANDS ||--o{ LEADS : has_leads
  USERS ||--o{ EVENTS : creates
  USERS ||--o{ LEADS : assigned_manager
  USERS o|--o{ LEADS : creates
  USERS o|--o{ LEADS : last_attendant
  EVENTS o|--o{ LEADS : optional_event
  LEAD_PHOTOS o|--o{ LEADS : optional_photo
  LEADS ||--o{ LEAD_PHONES : extra_numbers
  LEADS ||--o{ LEAD_VISITS : visit_history
  USERS ||--o{ LEAD_VISITS : attends
  USERS ||--o{ LEAD_VISITS : records
  LEADS ||--o{ LEAD_FILES : attachments
  USERS ||--o{ LEAD_FILES : uploads
  LEADS ||--o{ IDEMPOTENCY_KEYS : request_replay
  USERS ||--o{ AUTH_SESSIONS : sessions
  USERS ||--o{ NOTIFICATIONS : receives
  LEADS o|--o{ NOTIFICATIONS : optional_lead
  USERS ||--o{ PUSH_SUBSCRIPTIONS : devices
  USERS o|--o{ AUDIT_LOGS : actor
```

### How to read the schema

- **Organization and tenancy:** a brand contains sub-brands; sub-brands have locations.
  Brand admins are associated through the many-to-many `brand_admins` table. A sub-brand
  has an owner (`assigned_user_id`) and an optional assignment-rotation cursor. Managers
  can be associated with a sub-brand through `users.sub_brand_id`.
- **Check-ins and follow-up:** `leads` is the central enquiry/check-in record. It stores
  brand and sub-brand IDs, the assigned manager, and optional creator, event, photo, and
  latest-attendant references. Public check-ins have no `created_by` user. `lead_visits`
  is the visit history; `lead_phones` holds extra numbers; `lead_files` stores uploaded
  file bytes and `lead_photos` stores uploaded photos.
- **Safe request retries:** `idempotency_keys` has a unique key and points to the lead
  created for that request, allowing the API to return the same result for a retried
  submission instead of creating another record.
- **Authentication and notifications:** `auth_sessions` stores a hash of the session
  cookie token, not the raw token. `notifications` stores the in-app feed; a
  `push_subscriptions` row represents a browser/device opted in to web push.
- **Auditing:** `audit_logs.user_id` identifies the actor when one exists. `entity_type`
  and `entity_id` form a polymorphic reference, so `entity_id` intentionally has no
  foreign key to one particular business table.
- **Tenant keys on leads and events:** these records keep their `brand_id` and
  `sub_brand_id` references so queries and access checks can scope data to the correct
  organization.

Foreign-key delete behavior is intentional: some dependent data cascades (for example,
extra lead phone rows), while audit actors can be cleared without deleting the log.
Several business records use restrictive references so users cannot silently delete
entities still referenced by check-ins or events.

## Database and migrations

- The API uses SQLite through SQLAlchemy. The default local URL is
  `sqlite:///./check-in.sqlite3`, resolved from the API working directory.
- The local application database is `apps/api/check-in.sqlite3`; an initial local backup
  is `apps/api/check-in-backup.sqlite3`. Database files are ignored by Git and are not
  included in a fresh clone. Arrange an approved data restore separately if you need
  existing records; migrations create the schema, not the application's private data.
- The API enables SQLite foreign-key enforcement and provides SQLite-compatible UUID,
  JSON, and timezone behavior.
- Alembic history is under `apps/api/migrations/versions/`. For a brand-new SQLite file,
  the migration environment creates the current model schema and stamps the current
  revision. Some historical migration operations were written for PostgreSQL, so they are
  not replayed to bootstrap a fresh SQLite database.
- Keep model and migration changes aligned. Test schema changes against a fresh SQLite
  database and an upgraded database before release.

### Migrate

From the repository root:

```powershell
npm run db:migrate
```

### Back up and restore

Stop the API before copying the SQLite database so the backup is consistent. Keep backups
outside source control and protect them as application data:

```powershell
Copy-Item apps/api/check-in.sqlite3 apps/api/check-in-backup.sqlite3
```

To restore, stop the API, preserve the current database separately, then copy the chosen
backup to `apps/api/check-in.sqlite3` and start the API again. Never commit a database
containing real visitor or account data.

## Local development

### Requirements

- Node.js and npm (the root npm workspace manages the web app and shared scripts).
- Python 3.12 or newer.
- [`uv`](https://docs.astral.sh/uv/) for API dependencies and commands.

### First-time setup

Run these commands from the repository root in PowerShell:

```powershell
Copy-Item apps/api/.env.example apps/api/.env
npm ci
Set-Location apps/api
uv sync
uv run python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Copy the generated value into `SECRET_KEY` in `apps/api/.env`. The key must be at least
32 characters. Keep `.env` private and never commit it. Then return to the repository root
and initialize the database:

```powershell
Set-Location ..\..
npm run db:migrate
```

### Run the application

Start the API and web development server together:

```powershell
npm run dev
```

- Web app: `http://localhost:5173`
- API: `http://127.0.0.1:8000`
- Swagger UI: `http://127.0.0.1:8000/api/docs`
- API readiness: `http://127.0.0.1:8000/health/ready`

The Vite development server proxies `/api` to `http://localhost:8000`. To run one part
separately, use `npm run dev:api` or `npm run dev:web` from the repository root.

### Create the first administrator

After applying migrations, create an interactive super-admin account:

```powershell
Set-Location apps/api
uv run python -m app.cli create-super-admin --email you@example.com --name "Your Name"
```

The command prompts for a password. For local-only demonstration data, the API also
provides `uv run python -m app.cli seed`; it refuses to run in production and creates
demo accounts and records. Do not use demo accounts or demo credentials for real users.

## Testing and linting

From the repository root:

```powershell
npm test
npm run lint
npm run build
```

These workspace commands run the API and web checks where available. To run just one app:

```powershell
npm run test --workspace @check-in/api
npm run lint --workspace @check-in/api
npm run test --workspace @check-in/web
npm run lint --workspace @check-in/web
npm run build --workspace @check-in/web
```

API tests use a temporary SQLite database by default and remove it when the test process
exits. They do not use or overwrite the local application database.

## Configuration

The API reads `apps/api/.env` when run from the API workspace. Begin with
`apps/api/.env.example`. The most important settings are:

| Setting | Purpose |
| --- | --- |
| `SECRET_KEY` | Required secret used by the application; use a unique random value of at least 32 characters |
| `DATABASE_URL` | SQLAlchemy database URL; local default is `sqlite:///./check-in.sqlite3` |
| `ENVIRONMENT` | `development`, `test`, or `production`; production hides docs by default |
| `COOKIE_SECURE` | Set `true` when the API is served over HTTPS; required for cross-site secure cookies |
| `CORS_ORIGINS` | Exact browser origins allowed to call the API; do not use `*` |
| `DOCS_ENABLED` | Optional override for API docs availability |
| `APP_TIMEZONE` | Timezone used for dashboard date boundaries; defaults to `Asia/Kolkata` |
| `DEFAULT_PHONE_REGION` | Default region used while validating phone numbers; defaults to `IN` |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Optional browser push configuration |
| `DUPLICATE_CHECKIN_WINDOW_MINUTES` | Duplicate submission window; defaults to 15 minutes |
| `PUBLIC_LEAD_RATE_LIMIT_PER_MINUTE` | Public check-in request limit; defaults to 20 per minute |

Environment variable names are case-insensitive through the settings loader. When deploying,
configure secrets through the platform's secret manager instead of committing an `.env`
file.

## Deployment and operations

### SQLite requirements

SQLite is appropriate for local development and a small deployment with one API process.
The API host must provide a **persistent writable disk** for the database. Do not run this
SQLite-backed API on a serverless or ephemeral filesystem: database changes may disappear
when the instance is recycled. Multiple API processes or replicas also conflict with the
single-instance assumptions of the in-process rate limiters and SQLite write workload.

For a larger or horizontally scaled deployment, use a server database and review the
SQLite-specific behavior and migrations before changing database engines.

### Web and API hosting

The web app can be built and hosted separately from the API. `apps/web/vercel.json`
currently contains an API rewrite destination; update it to the correct API host for the
deployment. The API host must retain the SQLite file across restarts.

For a separate web origin:

- Set the API `CORS_ORIGINS` to the exact web origin.
- Serve both sites over HTTPS.
- Set `COOKIE_SECURE=true` so the session cookie uses secure cross-site settings.
- Ensure the browser sends credentials and that the API allows credentials for that exact
  origin.
- Keep API and web routing paths consistent; the client calls `/api/v1`.

### Operational endpoints and logs

- Use `/health/live` for process liveness and `/health/ready` for API-plus-database
  readiness.
- In production, keep `ENVIRONMENT=production`, use HTTPS, use a unique `SECRET_KEY`, and
  keep API docs disabled unless there is a specific reason to expose them.
- Preserve the SQLite database and backups as sensitive data. They contain account and
  visitor information.
- Push notifications are optional; missing VAPID keys disable web push without disabling
  the in-app notification feed.

## Further reading

- [API routers](apps/api/app/modules/)
- [Application startup](apps/api/app/main.py)
- [Database configuration](apps/api/app/core/database.py)
- [Authorization and row-level scope](apps/api/app/core/permissions.py)
- [Alembic migrations](apps/api/migrations/)
- [Frontend route table](apps/web/src/app/router.tsx)
- [Frontend API client](apps/web/src/lib/api.ts)
