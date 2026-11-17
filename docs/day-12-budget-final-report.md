# Day 12 — Budget Management

Workspace: `C:\Projects\FieldOps-Pro`. Work began 11 November 2026 and completed
16 November 2026 after interrupted sessions. Dates use Asia/Beirut.

**Day 12 status: PASS for the implemented local acceptance scope.** Production
build and ESLint pass; **131 frontend unit tests, 186 backend tests and 82 real
browser scenarios pass**, with zero failures or skips in the final runs. The
disposable PostgreSQL runtime was removed. Development records and schema remain
unchanged. No commits, pushes or deployments were made.

## Scope and preservation

The initial local Git status was clean on `main`. The requirements, database
design, architecture and Day 11 final report were reviewed before implementation.
No existing financial implementation was found. Existing authentication,
organization/membership, archive, event, scoped-query and inventory patterns were
reviewed and preserved. No commits, pushes, PRs, deployments, resets or reverts
were performed. Day 13 was not started.

All test writes target explicitly named disposable PostgreSQL databases. The
development database was not migrated, seeded or repaired. Its initial read-only
audit recorded 18 tables at revision `a91c4e7b2d60`; the legacy lowercase `owner`
membership was left unchanged.

## Delivered behavior

- Event budgets and general organization budgets are disjoint spending envelopes.
  Each income/expense belongs to exactly one budget and inherits its immutable
  organization, event and currency. General budgets are not event rollups.
- Income and expenses share a precise financial-record model with category,
  description, date and actor. Categories are free-form labels rather than an
  independently managed taxonomy.
- Planned spending, actual expenses, remaining budget, income and net cash are
  shown per budget and per currency. Remaining = planned − posted expenses;
  net = posted income − posted expenses. Overspending is visible as a negative
  balance rather than rejected or silently clamped.
- USD, EUR, GBP and LBP are supported with two decimal places. No exchange-rate
  conversion or mixed-currency total is provided.
- Amounts enter as decimal strings and use Python Decimal/PostgreSQL
  `NUMERIC(14,2)`. The per-record maximum is `999999999999.99`; aggregate totals
  may exceed it. Numeric JSON values, nonfinite values, exponents, excess
  precision, negative amounts and invalid text/dates are rejected. Planned
  amounts may be zero; income and expenses must be positive.
- Corrections require a reason and expected version. Archive/restore replaces
  budget deletion; void replaces financial-record deletion. Voids keep the
  record and remove it from totals. Archived budgets remain in historical totals.
- Every successful mutation stores before/after values, actor, timestamp, action
  and reason, plus a durable organization-scoped operation receipt. An unchanged
  retry returns the original response; changed payload/route/actor reuse conflicts.
- Organization locks serialize financial writes against one another and against
  organization archival. Membership is rechecked after acquiring the lock.
- Archived events reject new budgets and new records, while existing records can
  still be corrected or voided when their budget and organization are active.
- The responsive Budget management page includes protected navigation, budget
  creation/editing/archive/restore, income/expense creation/correction/void,
  summaries, audit history, search, record type/status/budget/event filters,
  complete API pagination, loading/error/retry/empty states and success feedback.
- Workspace/session changes cancel reads, remount financial page state and
  suppress stale mutation callbacks. Unchanged form retries retain operation IDs,
  including after a committed response is lost and the subsequent refresh fails.

## Financial permission matrix

| Active canonical role | Financial reads, totals and audit | Financial writes |
| --- | --- | --- |
| Owner | Yes | Yes |
| Treasurer | Yes | Yes |
| Admin | Yes | No |
| Logistics | No | No |
| Member | No | No |
| Viewer | No | No |
| Inactive membership / outsider | No | No |

Backend checks are authoritative. Disallowed active roles receive 403;
nonmembers and cross-organization resource lookups receive 404. UI navigation
and route gating follow the same matrix. Archived organizations reject writes.
Existing Owner/Admin membership administration is unchanged; an Admin can assign
Treasurer. This policy is not separation of duties against an adversarial
membership administrator.

## API and migration

All paths below start with `/api/v1/finance`. Reads and resource mutations require
`organization_id` in the query; creates carry it in the body. Every mutation
requires an `operation_id` UUID. Updates and lifecycle actions additionally
require `expected_version` and a nonempty `reason`.

| Path | Methods / purpose |
| --- | --- |
| `/budgets` | GET list/filter; POST create |
| `/budgets/{id}` | GET detail/totals; PATCH name/planned amount |
| `/budgets/{id}/archive`, `/restore` | POST reversible lifecycle |
| `/budgets/{id}/history` | GET ordered audit history |
| `/entries` | GET list/search/filter; POST income/expense |
| `/entries/{id}` | GET detail; PATCH description/category/amount/date |
| `/entries/{id}/void` | POST final void retaining history |
| `/summary` | GET organization totals grouped by currency |

List/history endpoints accept `limit` 1–100 and nonnegative `offset`. No financial
DELETE route exists. The frontend requests all pages before publishing a complete
list and displays records/history in increments of 50.

Alembic revision `b12f01a7c902` follows `a91c4e7b2d60`. It adds four financial
tables and the event organization/id unique constraint needed for composite
tenant foreign keys. PostgreSQL triggers retain budgets/records, prevent
audit/receipt rewriting or truncation, enforce immutable identities and inherited
currency/event, require version advancement and prevent editing void records.
Downgrade is permitted only when all financial tables are empty; it refuses to
discard accounting history. Development migration is intentionally not applied.

## Files created or modified

Created:

- `backend/alembic/versions/b12f01a7c902_budget_management.py`
- `backend/app/models/finance.py`
- `backend/app/schemas/finance.py`
- `backend/app/services/finance.py`
- `backend/app/routers/finance.py`
- `backend/tests/test_budget_integration.py`
- `backend/tests/test_budget_migration.py`
- `frontend/src/pages/BudgetsPage.tsx`
- `frontend/src/features/budgets/api.ts`
- `frontend/src/features/budgets/types.ts`
- `frontend/src/features/budgets/policy.ts`
- `frontend/src/features/budgets/queries.ts`
- `frontend/src/features/budgets/formSchemas.ts`
- `frontend/src/features/budgets/useFinanceMutation.ts`
- `frontend/src/features/budgets/useFinancePanelFocus.ts`
- `frontend/src/features/budgets/FinanceForms.tsx`
- `frontend/src/features/budgets/BudgetHistory.tsx`
- `frontend/tests/budgets.test.mjs`
- `frontend/tests/budgets.browser.mjs`
- `docs/day-12-budget-final-report.md`

Modified:

- `backend/app/main.py` — register the financial router.
- `backend/app/models/__init__.py` — register financial models.
- `backend/app/models/event.py` — matching composite unique constraint.
- `backend/tests/qa_runtime.py` — safe disposable-only Alembic migration action.
- `backend/tests/test_inventory_order_migration.py` — preserve historical inventory
  constraint checks, then upgrade to current head before comparing all model metadata.
- `frontend/src/App.tsx` — protected budgets route.
- `frontend/src/components/layout/AppLayout.tsx` — financial-role navigation.
- `frontend/src/features/organizations/OrganizationProvider.tsx` — cancel finance
  queries on workspace changes.
- `frontend/package.json` — budget unit/browser commands.
- `docs/requirements.md`, `docs/database.md`, `docs/architecture.md` — financial
  access, accounting and implementation contracts.

## Verification results

The final verification environment is PostgreSQL 17 in the labelled disposable
container `fieldops-qa-ee9c87af2abc`. A fresh database was migrated from base to
`b12f01a7c902` before HTTP tests, so database triggers are installed. The prior
labelled QA container from the interrupted sessions was removed safely. No
unobserved or interrupted test run is counted as a pass.

Commands are from the repository root except npm commands, which run in `frontend/`.

| Exact command | Result | Counts / notes |
| --- | --- | --- |
| `.\backend\.venv\Scripts\python.exe -B backend/tests/qa_runtime.py start` | PASS | Fresh labelled disposable container |
| `.\backend\.venv\Scripts\python.exe -B backend/tests/qa_runtime.py migrate` | PASS, exit 0 | Complete Alembic chain to Day 12 |
| `npm test` | PASS, exit 0 | 131 passed, 0 failed, 0 skipped; 16 budget tests |
| `npm run build` | PASS, exit 0 | TypeScript and Vite production build after lint fixes |
| `npm run lint` | PASS, exit 0 | Final run clean; initial error/warning fixed below |
| `.\backend\.venv\Scripts\python.exe -B backend/tests/qa_runtime.py test 'test_budget*.py'` | PASS, exit 0 | 26 passed, 0 failed, 0 skipped; 62.043 seconds; 21 integration + 5 migration |
| `.\backend\.venv\Scripts\python.exe -B backend/tests/qa_runtime.py test 'test_*.py'` | PASS, exit 0 | 186 passed, 0 failed, 0 skipped; 414.796 seconds; includes all budget and Day 11 inventory suites, migrations and core regressions |
| `.\backend\.venv\Scripts\python.exe -B backend/tests/qa_runtime.py browser tests/budgets.browser.mjs` | PASS, exit 0 | Final expanded run: 24 scenarios, 0 failed, 0 skipped |
| `.\backend\.venv\Scripts\python.exe -B backend/tests/qa_runtime.py browser tests/inventory.browser.mjs` | PASS, exit 0 | 20 Day 11 scenarios, 0 failed, 0 skipped |
| `.\backend\.venv\Scripts\python.exe -B backend/tests/qa_runtime.py browser tests/day9.browser.mjs` | PASS, exit 0 | 18 core workflow scenarios, 0 failed, 0 skipped |
| `.\backend\.venv\Scripts\python.exe -B backend/tests/qa_runtime.py browser tests/onboarding.browser.mjs` | PASS, exit 0 | 12 onboarding scenarios, 0 failed, 0 skipped |
| `.\backend\.venv\Scripts\python.exe -B backend/tests/qa_runtime.py browser tests/qa-improvements.browser.mjs` | PASS, exit 0 | 8 administration/notification/archive scenarios, 0 failed, 0 skipped |
| `.\backend\.venv\Scripts\python.exe -B backend/tests/inventory_data_audit.py --development-read-only` | PASS, exit 0 | All 18 table counts and SHA-256 fingerprints match the entry audit; revision unchanged; read-only transaction verified |
| `.\backend\.venv\Scripts\python.exe -B backend/tests/qa_runtime.py stop` | PASS, exit 0 | Label-verified disposable container and ignored credential state removed |
| `git diff --check` | PASS, exit 0 | No whitespace errors; only Git line-ending notices |

All five browser suites passed: **82 scenarios total**. The full backend rerun
passed all **186 tests**, including the previously affected setup, production
import and migration parity checks. The 26 focused budget tests overlap the full
suite and are not added again. Backend tests use the repository's unittest
runner; no pytest result is claimed.

The first budget browser run completed 3 scenarios and timed out while opening
the next record form. The harness had waited for the HTTP response but not the
asynchronous success callback that closes the prior editor. It now waits for the
editor to close; the corrected 22-scenario run and expanded 24-scenario run passed.
Repeated runs are not added together as unique coverage.

The first full backend attempt exposed an old migration parity assertion that
compared the Day 11 schema with current metadata, now including finance. The
inventory constraints remain tested at their historical revision, and the final
whole-schema comparison now upgrades to current head. That interrupted run also
reported inventory movement, notification and onboarding class setup errors and
a production-import test error; its final traceback and total were not retained,
so no full-suite success is claimed from that attempt. The subsequent complete
run passed all 186 tests and is captured in a persistent local log. Two onboarding/QA browser attempts
ended before any writes or scenarios because the isolated server did not return
verified database identity within startup time; subsequent reruns passed all
12 and 8 scenarios respectively. No startup deadline or assertion was relaxed.

Budget browser evidence covers real Owner/Treasurer writes, Admin read-only
access, restricted roles making no financial reads, exact currency totals,
stale-version errors, lost response plus failed refresh, correction/void history,
tenant isolation, archive guards, workspace switching, replacement-account
confidentiality and mobile creation. No browser runtime errors were observed in
the successful run. Desktop 1280px and mobile 390px screenshots were visually
reviewed; financial tables scroll inside their container and document-width
assertions passed.

Saved visual evidence:

- [Desktop](C:/Users/Admin/.codex/visualizations/2026/11/11/01a1ca68-a0c0-7d21-9066-27633c245bd1/day12-qa/day12-budget-desktop.png)
- [Mobile](C:/Users/Admin/.codex/visualizations/2026/11/11/01a1ca68-a0c0-7d21-9066-27633c245bd1/day12-qa/day12-budget-mobile.png)
- [Full backend test log](C:/Users/Admin/.codex/visualizations/2026/11/11/01a1ca68-a0c0-7d21-9066-27633c245bd1/day12-qa/backend-final.log)
- [Development preservation evidence](C:/Users/Admin/.codex/visualizations/2026/11/11/01a1ca68-a0c0-7d21-9066-27633c245bd1/day12-qa/development-preservation.json)

## Issues fixed during implementation and review

- Existing event archival has no restore action. Financial corrections and voids
  therefore remain possible for existing entries after event archival, while new
  activity is blocked.
- A failed post-save refresh could unmount the editor and lose its retry key.
  Editors now remain mounted through read errors and retain their submitted values.
- Frontend leading-zero validation and description limits were aligned with the
  backend. NUL text and non-ISO dates receive validation errors.
- Initial migration constraint tests could fail on the version trigger before
  exercising money constraints. They now advance the version appropriately, test
  invalid inserts and include successful update controls.
- The existing test server creates metadata tables but does not install migration
  triggers. The QA runner now supports a verified disposable-only migration step
  so final HTTP/browser tests can exercise the actual Alembic schema.
- Initial lint reported one Fast Refresh export error and one React Hook Form
  watch/compiler warning. The focus hook now has its own module, and the entry
  selector uses `useWatch`. The subsequent build and lint runs both passed.
- The existing inventory migration parity test assumed Day 11 was still schema
  head. Historical inventory constraints remain verified at that revision; only
  the final comparison of all current models advances to the current head.

## Security findings

Security review and executed tests found no financial tenant-isolation or role
bypass in the implemented flows. Current active membership and write permission
are checked before receipt replay, and an archived organization rejects writes
even when a previous operation ID is supplied. The backend derives financial
event/currency from the owned budget, rejects forged immutable fields and uses
composite tenant foreign keys plus migration triggers. Concurrent duplicate
requests have one effect; stale edits receive 409; rejected operations leave
financial rows and audit history unchanged.

Restricted frontend roles do not fetch financial records. Delayed responses from
an Owner session do not reveal finance data after Member login. Organization
archival remains serialized with writes. The unchanged development fingerprints
provide direct preservation evidence; no legacy membership was elevated or repaired.

Browser coverage uses installed Chrome with desktop/mobile viewports. Other
browser engines and exhaustive assistive-technology testing were not performed.

## Remaining limitations and readiness

- This is a budget and cash-activity tracker, not a double-entry general ledger,
  bank reconciliation system, tax engine or approval workflow.
- Only the four listed currencies are supported; no conversion is implied.
- Categories are labels. Historical event names are not duplicated into financial
  records; archived/unavailable events retain their UUID association in the UI.
- Operation receipts are durable server-side. Client retry keys survive while the
  editor is mounted; closing it or reloading starts a new operation. Check existing
  history before deliberately recreating an uncertain submission after a reload.
- Complete list retrieval uses browser memory proportional to record count. Offset
  pages and independent summary/list requests are not a shared snapshot during
  external concurrent writes. Refresh to reconcile external changes.
- Audit generation is enforced through application transactions. A privileged DB
  operator can bypass application procedures; database superuser tamper resistance
  and external immutable backups are outside this local milestone.
- Development schema remains at its original revision. Running the module against
  that database requires a separately authorized migration; it was not performed.

Day 12 is ready to serve as the local code baseline for Day 13, within the stated
limitations. No unresolved defect was found in the completed acceptance scope.
Day 13 work was not started.

## Final local state and cleanup

All changes remain local and uncommitted on `main`; nothing is staged. The
labelled QA container `fieldops-qa-ee9c87af2abc` and `.env.qa-runtime` are absent,
and no `day9_server` test process remains. The existing `fieldops-db` container
remains available on loopback port 5432. The final read-only audit on 16 November
verified all 18 initial fingerprints, zero mismatches, and unchanged revision
`a91c4e7b2d60`. No development financial tables or records were created.

The new migration is provided and tested, but is intentionally unapplied to the
development database under the user's restriction. **No commits, pushes, PRs,
deployments, destructive worktree operations or Day 13 implementation occurred.**
