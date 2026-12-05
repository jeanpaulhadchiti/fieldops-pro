
# FieldOps Pro — Software Requirements

## 1. Project Overview

FieldOps Pro is a web application that helps
organizations manage events, equipment,
budgets, tasks, and participants.

## 2. Problem Statement

Organizations often use Excel, WhatsApp,
and paper to manage their activities.

This can cause:
- Missing equipment
- Budget errors
- Duplicate information
- Poor task coordination
- Difficult reporting

## 3. Target Users

- Scouting organizations
- Sports clubs
- NGOs
- Event organizers

## 4. User Roles

- Owner: Manages the organization
- Admin: Manages events and members
- Treasurer: Manages budgets
- Logistics Manager: Manages inventory
- Member: Manages assigned tasks
- Viewer: Read-only access

## 5. Core Requirements (MVP)

FR-01: Users can register and log in.
FR-02: Users can create organizations.
FR-03: Admins can manage member roles.
FR-04: Authorized users can create events.
FR-05: Organizers can register participants.
FR-06: Organizers can assign tasks.
FR-07: Users can track equipment quantities.
FR-08: Users can reserve available equipment.
FR-09: Treasurers can record event expenses.
FR-10: Users can view event summaries.

## 6. Professional Release Features

FR-11: Users can import CSV/Excel files.
FR-12: Users can generate reports.
FR-13: Users can receive notifications.
FR-14: Selected actions work offline.
FR-15: Offline changes synchronize safely.

## 7. Advanced Features

FR-16: AI assistant for authorized data.
FR-17: QR code equipment tracking.
FR-18: Microsoft Power Platform integration.

## 8. Business Rules

BR-01: Users can only access authorized data.
BR-02: Reservations cannot exceed available stock.
BR-03: Expenses must have valid amounts.
BR-04: Important changes must be auditable.
BR-05: Offline actions require server validation.
BR-06: Retried actions must not create duplicates.

## 9. Non-Functional Requirements

- Secure authentication and authorization
- Responsive desktop and mobile design
- Reliable database transactions
- Automated testing
- Clear error handling
- Documented APIs
- Cloud deployment
- Database backups

## 10. Initial Acceptance Criteria

- A user can log in and create an event.
- An organizer can assign a task.
- Equipment availability is calculated correctly.
- Conflicting reservations are rejected.
- An expense updates the event budget.
- Unauthorized users cannot access private data.

## 11. Development Approach

Phase 1: Full-stack foundation
Phase 2: Authentication and events
Phase 3: Inventory, tasks, and budgets
Phase 4: Data imports and reporting
Phase 5: Offline synchronization
Phase 6: Testing, security, and deployment
Phase 7: Optional advanced features

Status: Draft — To be refined with user feedback.

## Day 12 — Financial access and accounting contract

Financial records are restricted independently of ordinary workspace visibility.
Only active canonical memberships grant access; role spelling is case-sensitive.

| Role | Budgets, records, totals, audit history | Create/edit/archive budgets; record/edit/void income and expenses |
| --- | --- | --- |
| Owner | Read | Yes |
| Treasurer | Read | Yes |
| Admin | Read | No |
| Logistics | No | No |
| Member | No | No |
| Viewer | No | No |
| Inactive member / outsider | No | No |

Admin financial visibility supports event oversight; management of money remains
with Owner and Treasurer. Viewer is not a blanket grant to confidential data.
Existing Owner/Admin membership administration remains unchanged: those roles
can assign Treasurer, so this is not separation of duties against an adversarial
organization administrator. Stronger approval workflows are outside this milestone.

Each budget is a disjoint spending envelope for either one event or general
organization activity. A general budget is not a parent total for event budgets.
Each income/expense belongs to exactly one budget and inherits its organization,
event and currency. Multiple budgets may cover an event without duplicating any
record. Event/currency and record budget/type are immutable after creation.

- Planned amount is a spending allowance; income is recorded separately.
- Spent is posted expenses; remaining is planned minus spent (negative means
  overspent); net cash is posted income minus posted expenses.
- Currency totals include active and archived budgets, excluding void records.
  USD, EUR, GBP and LBP are supported with at most two decimal places. There is
  no exchange-rate conversion or combined cross-currency total.
- API amounts must be ordinary decimal strings. No floating-point values,
  exponent notation, nonfinite values, negative amounts, or precision beyond two
  places are accepted. Planned amounts may be zero; records must be positive.
- Budget and record modifications require an optimistic version, operation UUID
  and reason. Successful retries return their original result. Reusing an
  operation UUID for another request or actor conflicts.
- Archive/restore and void replace destructive deletion. Before/after snapshots,
  actor, timestamp and reason are retained; audit history is append-only.
- Archived organizations reject financial writes. Unauthorized direct API calls
  are denied even if navigation controls are bypassed.

## Day 13 — Organization analytics

- Active organization members can view live organization-wide event, participation,
  task, and inventory statistics and navigate to the underlying modules.
- Upcoming events are scheduled planned or active events with a start at or
  after the current cutoff. Operational counts exclude archived and cancelled
  events. The status breakdown includes visible cancelled events.
- Attendance rates use active registrations in completed events that have started
  or in events with recorded check-ins. The dashboard shows the eligible
  registration count and marks the rate unavailable when that count is zero.
- Tasks use the operational event scope. A past due date on an unfinished task
  marks it overdue. Inventory counts use active items and the strict threshold
  `current_quantity < minimum_quantity`. Zero stock is tracked independently.
- Dashboard financial reads follow the Day 12 access and accounting contract.
  General analytics contain only operational fields. Organization and session
  changes cancel reads and prevent results from appearing in the wrong workspace.
