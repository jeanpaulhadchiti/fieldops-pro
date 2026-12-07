# FieldOps Pro

**A full-stack operations platform for scout groups, sports clubs, NGOs, and event teams.**

Built with **React, TypeScript, FastAPI, and PostgreSQL** to bring events, people, tasks, equipment, and budgets into one organization-aware workspace.

**Project status:** Active portfolio project ┬╖ Core modules implemented through **Day 13 (December 2026)** ┬╖ [Frontend](frontend/) ┬╖ [Backend](backend/) ┬╖ [Architecture](docs/architecture.md)

> **At a glance:** This repository demonstrates end-to-end feature development, REST API design, relational data modeling, role-based access control, data validation, and automated testing. It is still under development: there is no public deployment or one-command fresh-machine setup yet.

## Why I built it

Small organizations often coordinate their activities across spreadsheets, messaging groups, and disconnected documents. FieldOps Pro explores a more organized way to manage events, participants, assignments, shared equipment, and finances in a single workspace, while keeping each organization's data separate.

## Implemented features

| Module | What it does |
| --- | --- |
| **Authentication & access** | Sign-up/sign-in, JWT sessions, active membership checks, and server-enforced organization-scoped permissions |
| **Organizations** | Workspace creation, discovery and join requests, membership administration, notifications, and safe archive/restore |
| **Events** | Event creation, search, details, lifecycle status changes, and permission-aware management |
| **Participants & attendance** | Participant directories, event registrations, attendance check-in, cancellations, bulk registration, and CSV/XLSX imports with validation |
| **Tasks** | Event-linked tasks, priorities, deadlines, assignees, and role-aware status updates |
| **Inventory ΓÇö Day 11** | Equipment, categories, storage locations, stock thresholds, search/filtering, stock movements, archive/restore, and movement audit history |
| **Budgets ΓÇö Day 12** | Event and organization budgets, income/expenses, per-currency summaries, corrections and voids, archive/restore, and audit history |
| **Analytics - Day 13** | Organization KPIs, event analytics, attendance, task progress, inventory warnings, and role-protected financial summaries |
| **Quality & data isolation** | Frontend and backend tests, real-browser acceptance scenarios, authorization checks, and guarded organization/session changes |

### Inventory management (Day 11)

- Track equipment by category, storage location, SKU, quantity, and minimum-stock threshold.
- Record stock opening, receipt, issue, return, and adjustments instead of editing stock quantities directly.
- Review movement history and prevent invalid stock actions through backend validation.
- Enforce organization boundaries and role-based write access.

[Inventory implementation and QA report](docs/day-11-inventory-final-report.md)

### Budget management (Day 12)

- Create event-specific or general organization budgets and record income and expenses.
- View planned spending, actual expenses, remaining budget, and net cash **by currency**; currencies are not converted or mixed into a single total.
- Correct or void financial records with reasons and retained audit history; archive budgets without deleting accounting data.
- Apply financial permissions: **Owner/Treasurer can write; Admin has read-only access**. Other roles do not have financial access.

[Budget implementation and QA report](docs/day-12-budget-final-report.md)

### Analytics and Operations Dashboard (Day 13)

- Organization-scoped operational KPIs.
- Event, attendance and task analytics.
- Inventory warnings and low-stock indicators.
- Role-protected financial summaries by currency.
- Responsive desktop and mobile dashboard.

[Analytics implementation and QA report](docs/day-13-analytics-final-report.md)

### Workspace interface (Day 13.5)

The application provides light, dark, and system themes, a collapsible desktop
sidebar, keyboard-accessible mobile navigation, and a shared visual system for
authentication, operations, and organization administration. The overview uses
real task counts and keeps each currency's spending separate.

[Redesign report and screenshot gallery](docs/day-13.5-ui-ux-redesign-final-report.md)

## Technology stack

| Layer | Technology |
| --- | --- |
| **Frontend** | React, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query, React Hook Form, Zod |
| **Backend / REST API** | Python, FastAPI, Pydantic |
| **Database** | PostgreSQL, SQLAlchemy, Alembic migrations |
| **Data import** | CSV/XLSX processing and openpyxl |
| **Local infrastructure** | Docker Compose |
| **Testing / quality** | TypeScript, ESLint, Node test runner, Python integration tests, real-browser acceptance testing |

### Architecture

```text
Browser
  |
React + TypeScript UI
  | HTTP / JSON
FastAPI REST API
  | Authentication ┬╖ authorization ┬╖ business rules
SQLAlchemy + Alembic
  |
PostgreSQL
```

The backend enforces permissions and tenant isolation; hiding controls in the frontend is not treated as a security boundary. Read more in the [architecture](docs/architecture.md), [database design](docs/database.md), and [requirements](docs/requirements.md).

## Verification

The [Day 13 QA report](docs/day-13-analytics-final-report.md) records the **latest completed local acceptance run**:

- **137 frontend tests passed**
- **193 backend tests passed**
- **94 real-browser scenarios passed**
- Production frontend build and ESLint checks passed.

These are **documented local test results**, not claims of a running CI pipeline or production deployment. The report includes the test environment, exact commands, scope, and limitations.

Frontend checks from the `frontend/` directory:

```bash
npm ci
npm run build
npm run lint
npm test
```

Backend integration and real-browser tests require an **isolated disposable PostgreSQL test environment**. Follow the linked QA reports; do not run them against a development database.

## Explore the repository

| Directory | Contents |
| --- | --- |
| [`frontend/`](frontend/) | React pages, forms, state/query logic, and frontend tests |
| [`backend/`](backend/) | FastAPI routes, business logic, models, migrations, and backend tests |
| [`docs/`](docs/) | Architecture, requirements, database design, and feature/QA reports |

**Screenshots and live demo:** Not yet published. The repository currently provides source code and implementation documentation rather than a hosted demo.

## Local development

**Prerequisites:** Docker Compose, a compatible Node.js version for the project's Vite release, Python, and a previously provisioned backend Python environment.

> **Setup limitation:** The repository does not yet provide a consolidated backend dependency manifest or a clean-machine bootstrap script. These commands assume that the local Python environment is already installed and configured.

1. Create a local **uncommitted** root `.env` with strong `POSTGRES_PASSWORD` and `JWT_SECRET_KEY` values; never commit secrets.
2. From the repository root, start the PostgreSQL service:

   ```bash
   docker compose up -d db
   ```

3. From `backend/`, apply migrations **only to the intended configured local database** and start FastAPI using the provisioned environment:

   ```bash
   alembic upgrade head
   python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
   ```

4. From `frontend/`, start Vite:

   ```bash
   npm ci
   npm run dev
   ```

Open the URL printed by Vite (typically `http://localhost:5173`). Local FastAPI documentation is available at `http://127.0.0.1:8000/docs`.

For environment-specific commands and limitations, see the [frontend setup guide](frontend/README.md).

## Roadmap

- [x] Authentication, organization workspaces, and role-based permissions
- [x] Events, participant registration/attendance, and tasks
- [x] Join requests, notifications, archive/restore, and CSV/XLSX imports
- [x] Inventory and equipment movement tracking ΓÇö **Day 11**
- [x] Budgets, income/expenses, and financial audit trails ΓÇö **Day 12**
- [x] Analytics and dashboard improvements ΓÇö **Day 13**
- [ ] Equipment reservations
- [ ] Complete UI/UX redesign
- [ ] Downloadable reports and historical trends
- [ ] Offline-first workflows and synchronization
- [ ] AI Operations Copilot (planned; not implemented)
- [ ] Public screenshots/demo, reproducible setup, CI, and deployment

**Roadmap checkboxes describe repository implementation status, not production readiness.**

## Project documentation

- [System architecture](docs/architecture.md) ┬╖ [Requirements](docs/requirements.md) ┬╖ [Database design](docs/database.md)
- [Inventory delivery & verification ΓÇö Day 11](docs/day-11-inventory-final-report.md)
- [Budget delivery & verification ΓÇö Day 12](docs/day-12-budget-final-report.md)
- [CSV/XLSX participant import](docs/bulk-participant-registration.md)
- [Organization onboarding & permission improvements](docs/day-9.5-onboarding.md)

## Author

**Jean-Paul Hadchiti** ΓÇö Software development, APIs, databases, and operations workflows.

[GitHub profile](https://github.com/jeanpaulhadchiti)

*FieldOps Pro is an actively developed portfolio project. No license has been selected yet.*
