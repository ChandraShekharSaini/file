# Check-In API – Backend

## Overview

The `api` directory contains the backend application of the Check-In project. It is responsible for handling API requests, business logic, database operations, authentication, and application services.

The backend uses Python, SQLite, and Alembic for database migration management. Python dependencies and project configuration are managed through `pyproject.toml` and UV.

## Project Structure

```text
api/
│
├── app/
│   └── # Main backend application code
│
├── migrations/
│   └── # Database migration scripts managed by Alembic
│
├── scripts/
│   └── # Utility and automation scripts
│
├── tests/
│   └── # Automated backend tests
│
├── alembic.ini
│   └── # Alembic database migration configuration
│
├── check-in.sqlite3
│   └── # Main SQLite database
│
├── check-in-backup.sqlite3
│   └── # SQLite database backup
│
├── index.py
│   └── # Backend application entry point
│
├── package.json
│   └── # Node.js tooling and npm configuration
│
├── pyproject.toml
│   └── # Python project metadata and dependencies
│
├── requirements.txt
│   └── # Python package requirements
│
└── uv.lock
    └── # Exact locked Python dependency versions
```

## Directory and File Explanation

### 1. app/

Contains the main backend application code, including API endpoints, business logic, database models, schemas, and configuration.

### 2. migrations/

Contains database migration scripts managed by Alembic.

Migrations help manage database schema changes without manually recreating the database.

### 3. scripts/

Contains utility scripts for administrative tasks, database initialization, data importing, and other automation.

### 4. tests/

Contains automated tests to verify backend functionality, API endpoints, and database operations.

## Configuration Files

| File | Purpose |
|---|---|
| `index.py` | Backend application entry point |
| `alembic.ini` | Alembic migration configuration |
| `pyproject.toml` | Python project configuration and dependency definitions |
| `uv.lock` | Locks exact dependency versions for reproducible installations |
| `requirements.txt` | Python dependency list |
| `package.json` | Node.js tooling and npm configuration |

## Database

The project currently contains SQLite database files.

- `check-in.sqlite3`: Main application database.
- `check-in-backup.sqlite3`: Database backup.

SQLite is a lightweight relational database that stores data in a local file without requiring a separate database server.

## Dependency Management with UV

UV is a fast Python package and project manager.

It manages dependencies, virtual environments, and lock files.

### Important Commands

Install UV:

```bash
pip install uv
```

Install project dependencies:

```bash
uv sync
```

Update dependency lock file:

```bash
uv lock
```

Add a new dependency:

```bash
uv add fastapi
```

Add a development dependency:

```bash
uv add --dev pytest
```

Run Python application:

```bash
uv run python index.py
```

Run tests:

```bash
uv run pytest
```

## Database Migration with Alembic

Alembic manages database schema changes.

Apply all pending migrations:

```bash
uv run alembic upgrade head
```

Create a new migration:

```bash
uv run alembic revision --autogenerate -m "migration description"
```

Rollback one migration:

```bash
uv run alembic downgrade -1
```

View migration history:

```bash
uv run alembic history
```

## Running the Backend

### Step 1: Navigate to API directory

```bash
cd apps/api
```

### Step 2: Install dependencies

```bash
uv sync
```

### Step 3: Run database migrations

```bash
uv run alembic upgrade head
```

### Step 4: Start the backend

If `index.py` exposes a FastAPI instance named `app`, run:

```bash
uv run uvicorn index:app --reload
```

### Step 5: Run automated tests

```bash
uv run pytest
```

## Development Workflow

1. Update application code inside `app/`.
2. Update database models when schema changes are required.
3. Generate Alembic migration scripts.
4. Apply migrations to the database.
5. Write and execute tests inside `tests/`.
6. Update dependencies using UV when required.
7. Commit both `pyproject.toml` and `uv.lock` to version control.

## Version Control Recommendations

Recommended files to commit:

- Application source code
- Migration scripts
- Test cases
- `pyproject.toml`
- `uv.lock`
- `alembic.ini`

Avoid committing:

- Python virtual environments (`.venv/`)
- Python cache files (`__pycache__/`)
- Sensitive credentials and environment files
- Local database backups containing private or production data

**Note:** Verify the actual application entry point, database configuration, and package scripts before using the example commands. The structure above documents the files currently identified in this directory.