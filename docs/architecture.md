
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
- Authentication, organization membership, and role-based access
- Events, participants, attendance, tasks, and equipment inventory
- Budget management and the operations dashboard

## 7. Planned Components

- Offline storage using IndexedDB
- Offline synchronization API
- Historical reporting and exports
- CI/CD using GitHub Actions
- Cloud deployment

## 8. Architecture Principles

- Separation of concerns
- Modular backend design
- RESTful communication
- Secure database access
- Reliable database transactions
- Maintainable and testable code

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

## Day 13 operations dashboard

`GET /api/v1/analytics/overview` requires an authenticated active organization
membership. The analytics service scopes aggregates and previews to the selected
organization and uses a shared UTC cutoff for schedule, attendance, and overdue
calculations. SQL performs filtered counts and per-event registration grouping.
The three sorted previews return up to six records each. The overview is read-only
and has no new schema or migration.

React Query keys include organization ID and session generation. Workspace
switches cancel overview and financial reads. Session replacement cancels
requests and clears caches. The membership gate controls access to the workspace,
and only Owner, Treasurer, and Admin mount the dashboard financial panel. It
shares the Budget Management summary query and the existing finance API checks.
See the [Day 13 report](day-13-analytics-final-report.md) for counting rules and API fields.

## Workspace presentation

The React shell groups navigation by workspace, resources, and management.
Navigation and dashboard panels continue to consume the existing membership
and finance policies. Active organization, account identity, and query ownership
stay in the existing providers. Local appearance preferences contain only the
theme choice and desktop sidebar state.

Semantic Tailwind colors resolve to CSS custom properties in
`frontend/src/index.css`. A small same-origin script applies the saved theme
before React mounts. The appearance control subscribes to system color-scheme
changes. Shared forms, dialogs, row states, and charts inherit the same theme.
The spending indicator uses exact fixed-decimal strings from the finance API
and bounds the visual fill to the track. Currency amounts remain independent.
