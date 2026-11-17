
# FieldOps Pro — System Architecture

## 1. Architecture Overview

FieldOps Pro uses a three-tier architecture:

1. Frontend: React + TypeScript
2. Backend: Python + FastAPI
3. Database: PostgreSQL

The backend follows a modular monolith design.

## 2. Architecture Diagram

```mermaid
flowchart TD
    A["User / Browser"]
    B["React + TypeScript"]
    C["FastAPI REST API"]
    D["Business Logic"]
    E["SQLAlchemy + Psycopg"]
    F[("PostgreSQL")]

    A --> B
    B -->|"HTTP / JSON"| C
    C --> D
    D --> E
    E --> F
```

## 3. Frontend

Technology: React + TypeScript + Vite

Responsibilities:
- Display user interfaces
- Collect user inputs
- Call backend APIs
- Display server responses
- Manage frontend state

## 4. Backend

Technology: Python + FastAPI

Responsibilities:
- Handle API requests
- Validate data
- Authenticate users
- Enforce permissions
- Execute business logic
- Access PostgreSQL

## 5. Database

Technology: PostgreSQL 17

Responsibilities:
- Store organization information
- Store users and events
- Manage equipment and reservations
- Store tasks and financial records
- Maintain data integrity

## 6. Current Implementation

Completed:
- React frontend
- FastAPI backend
- PostgreSQL Docker container
- Frontend-to-backend communication
- Backend-to-database connection
- Health check endpoints

## 7. Planned Components

- Authentication and authorization
- Event and inventory services
- Budget and financial services
- Offline storage using IndexedDB
- Offline synchronization API
- CSV/Excel processing using Pandas
- Automated testing
- CI/CD using GitHub Actions
- Cloud deployment

## 8. Architecture Principles

- Separation of concerns
- Modular backend design
- RESTful communication
- Secure database access
- Reliable database transactions
- Maintainable and testable code
```

## Day 12 financial module

The `/api/v1/finance` router provides organization-scoped budgets, financial
entries, per-currency summaries and budget audit history. Financial authorization
is independent of event/inventory permissions: Owner and Treasurer manage,
Admin reads, other roles have no financial access. Every server request checks
active membership; frontend route and navigation gating only improve usability.

Request schemas accept exact decimal strings and forbid unknown fields. Amounts
use Python Decimal and PostgreSQL NUMERIC throughout. Currency and event scope
are fixed when a budget is created. Corrections change versioned records with
audited snapshots; voiding removes a record from actual totals while retaining
its original history. Budget archival preserves both records and totals.

Mutations serialize using organization locks, validate expected versions, and
commit audit records and durable operation receipts atomically. Operation UUIDs
make retries safe; a different payload or actor cannot reuse a successful key.
Archived organizations remain read-only at the API boundary.

The React budget page uses existing authentication, workspace selection, scoped
queries/mutations and shared UI components. Organization/session changes cancel
reads and suppress stale mutation feedback. Financial values remain strings
through the API and UI; no floating-point calculations or currency conversion
are performed. Summary labels distinguish spending allowance, remaining budget
and net cash. A failed save preserves its operation key for an unchanged retry.
