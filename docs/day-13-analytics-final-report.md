# Day 13 Operations Command Center

5 December 2026, Asia/Beirut

**Status: PASS.** The full backend suite, frontend build and lint, frontend unit
tests, dashboard Chrome suite, and five existing Chrome regression suites passed.

The dashboard reads organization-level operations from PostgreSQL and uses the
Day 12 finance endpoint for currency totals. It retains the Create event
shortcut, current role, service status and retry, and event navigation.

## Baseline and data preservation

The working tree was clean on `main` at `bb9028e` (`feat: complete Day 12 budget
management and QA`), tracking `origin/main`. The checked-in Alembic head and
the development database's read-only revision check both returned
`b12f01a7c902`. The QA runner provisioned its own labeled PostgreSQL 17
container and applied the existing migration chain there. The development
database, its records, memberships, and credentials were left intact.

## Dashboard behavior and definitions

| Display | Definition |
| --- | --- |
| Operational events | All organization events with no archive timestamp and status other than cancelled. The status breakdown shows every non-archived event, including a separate Cancelled count. |
| Upcoming schedule | Non-archived planned or active events starting at or after the UTC cutoff. The next six sort by start time and then ID. Active and completed counts reflect recorded status. |
| Organization participants | One count per participant-directory record. Multiple event registrations by the same participant do not increase this count. |
| Active registrations | Registered rows linking a participant in the selected organization to an operational event in the same organization. Cancelled registrations and events are excluded. |
| Attendance | Check-ins are active registrations with `attended_at` at or before the cutoff. The denominator is all active registrations at operational events with at least one such check-in or completed events whose start time has passed. A future event with no check-ins contributes no denominator even if marked completed early. |
| Attendance rate | Check-ins divided by eligible registrations, as a percentage rounded to one decimal. The UI displays the numerator and eligibility count. A zero denominator returns `null` and displays a dash. |
| Tasks | All tasks on operational events, grouped as to do, in progress, and done. Completion is done divided by total, rounded to one decimal. Zero tasks gives 0%. |
| Overdue | Unfinished tasks with a due time strictly before the cutoff on operational events, including unfinished tasks retained on completed events. The preview shows the six earliest due times, then ID. |
| Inventory | Active items exclude archived items. Low stock means `current_quantity < minimum_quantity`. Out of stock means `current_quantity = 0`, including zero minimum. Warning counts include either condition and count overlapping items once. The preview orders zero quantities first, then name and ID. |
| Finance | One row for each currency with budgets, among USD, EUR, GBP and LBP. Planned budget sums budget envelopes. Income and expenses sum posted records. Remaining budget is planned minus expense. Net cash is income minus expense. Archived budgets remain in totals and void entries are excluded. |

The date cutoff is a single timezone-aware UTC instant for each operational
response. The UI displays response and schedule times in the browser's time zone.
The task chart scales segments from counts and includes a text legend. The
overview, finance, and service status have independent loading and retry states.

## API contract

`GET /api/v1/analytics/overview?organization_id=<UUID>` accepts the existing
bearer token. It returns `200` for an active member, `401` for authentication
failure, `404` for absent or inactive membership or an unknown organization, and
`422` for a missing or invalid UUID. Successful responses specify
`Cache-Control: private, no-store`.

| Response field | Shape |
| --- | --- |
| `organization_id`, `as_of` | Organization UUID and timezone-aware ISO timestamp |
| `events` | `operational_total`, `upcoming`, `by_status` (planned, active, completed, cancelled), and `schedule` (ID, title, start time, status) |
| `participation` | `participants`, `active_registrations`, `attended`, `attendance_eligible_registrations`, and nullable `attendance_percentage` |
| `tasks` | `total`, `todo`, `in_progress`, `done`, `overdue`, `completion_percentage`, and `overdue_tasks` (task ID/title, event ID/title, due time) |
| `inventory` | `active_items`, `low_stock`, `out_of_stock`, `warning_count`, and `alerts` (item ID, name, unit, current and minimum quantities as decimal strings) |

Empty lists serialize as `[]` and empty counts as zero. Three bounded preview
queries complement five aggregate queries. The database performs counts, joins,
and grouping. Response size and query count stay bounded as workspace data grows.
No schema migration or new dependency was added.

`GET /api/v1/finance/summary?organization_id=<UUID>` remains the source for
`currency`, `planned_amount`, `income`, `spent`, `remaining`, and `net`.
Financial amounts remain decimal strings through display. The dashboard and
Budget Management share the same organization- and session-scoped summary query.

## Role access and isolation

| Active role | Operations dashboard | Finance panel and read API | Finance writes |
| --- | --- | --- | --- |
| Owner | Yes | Yes | Yes |
| Treasurer | Yes | Yes | Yes |
| Admin | Yes | Yes | No |
| Logistics | Yes | No | No |
| Member | Yes | No | No |
| Viewer | Yes | No | No |
| Inactive membership or outsider | No | No | No |

- The general endpoint verifies active membership before running analytics and
  never queries the ledger. Authorization tests cover an outsider, inactive
  membership, tenant-specific data, and direct finance requests for all six roles.
- Each aggregate and preview constrains organization scope. Registration rows
  must match both the event organization and participant-directory organization.
- The existing archived-workspace gate remains in effect in the frontend. Direct
  operational reads follow the existing active-membership model.
- React Query keys include the organization UUID and session generation. Switching
  scopes cancels reads, and the API client drops mismatched or late results.
  Logout and login replacement clear prior cache entries. Reselecting the same
  workspace leaves its in-flight reads intact.

## File inventory

| Change | File | Purpose |
| --- | --- | --- |
| Created | `backend/app/routers/analytics.py` | Authenticated read-only overview endpoint |
| Created | `backend/app/schemas/analytics.py` | Typed response and preview records |
| Created | `backend/app/services/analytics.py` | SQL aggregates and bounded previews |
| Created | `backend/tests/test_analytics_integration.py` | Disposable PostgreSQL HTTP tests |
| Modified | `backend/app/main.py` | Register analytics router |
| Created | `frontend/src/features/analytics/AnalyticsOverview.tsx` | KPIs, event schedule, attendance, task visualization, inventory warnings |
| Created | `frontend/src/features/analytics/FinancialOverview.tsx` | Role-gated per-currency display |
| Created | `frontend/src/features/analytics/api.ts` | Typed request with cancellation and scope checks |
| Created | `frontend/src/features/analytics/queries.ts` | Scoped overview hook |
| Created | `frontend/src/features/analytics/types.ts` | Overview API types |
| Created | `frontend/src/features/analytics/format.ts` | Count, rate, and chart formatting |
| Created | `frontend/tests/analytics.test.mjs` | Chart, API scope, abort, and session tests |
| Created | `frontend/tests/analytics.browser.mjs` | Real Chrome workflow, role, scope, and viewport checks |
| Modified | `frontend/src/pages/DashboardPage.tsx` | Integrate overview, finance, and existing actions |
| Modified | `frontend/src/features/organizations/OrganizationProvider.tsx` | Cancel analytics on an actual workspace switch |
| Modified | `frontend/src/features/budgets/queries.ts` | Share the existing finance summary hook |
| Modified | `frontend/package.json` | Register analytics test scripts |
| Modified | `README.md`, `frontend/README.md`, `docs/architecture.md`, `docs/requirements.md` | Document delivered milestones and operating rules |
| Created | `docs/day-13-analytics-final-report.md` | Delivery and QA record |

## Verification

Backend commands run from the repository root unless the command is listed as
running from `backend/`. npm commands run from `frontend/`.

| Command | Result |
| --- | --- |
| `\.venv\Scripts\python.exe -B -m alembic heads` and `\.venv\Scripts\python.exe -B -m alembic current` from `backend/` | Both returned `b12f01a7c902 (head)`. |
| `.\backend\.venv\Scripts\python.exe -B backend/tests/qa_runtime.py start` | Disposable PostgreSQL 17 ready. |
| `.\backend\.venv\Scripts\python.exe -B backend/tests/qa_runtime.py migrate` | Full existing chain applied on disposable PostgreSQL through `b12f01a7c902`. |
| `.\backend\.venv\Scripts\python.exe -B backend/tests/qa_runtime.py test 'test_analytics_integration.py'` | 7 passed in 35.857 seconds. |
| `.\backend\.venv\Scripts\python.exe -B backend/tests/qa_runtime.py test 'test_*.py'` | 193 passed in 486.157 seconds, including all 7 analytics tests, migrations, authentication, organizations, events, participants, tasks, inventory, budgets, and notifications. |
| `npm run build` | Passed. TypeScript check and Vite production build. |
| `npm run lint` | Passed. |
| `npm test` | 137 passed, including 6 analytics tests. Zero failures or skips. |
| `.\backend\.venv\Scripts\python.exe -B backend/tests/qa_runtime.py stop` | Removed the label-verified disposable container and local QA credential state after all suites finished. |

### Chrome

| Command | Result |
| --- | --- |
| `.\backend\.venv\Scripts\python.exe -B backend/tests/qa_runtime.py browser tests/analytics.browser.mjs` | 12 scenarios passed on the final build. |
| `.\backend\.venv\Scripts\python.exe -B backend/tests/qa_runtime.py browser tests/day9.browser.mjs` | 18 core workflow scenarios passed. |
| `.\backend\.venv\Scripts\python.exe -B backend/tests/qa_runtime.py browser tests/onboarding.browser.mjs` | 12 onboarding scenarios passed. |
| `.\backend\.venv\Scripts\python.exe -B backend/tests/qa_runtime.py browser tests/qa-improvements.browser.mjs` | 8 administration and notification scenarios passed. |
| `.\backend\.venv\Scripts\python.exe -B backend/tests/qa_runtime.py browser tests/inventory.browser.mjs` | 20 inventory scenarios passed. |
| `.\backend\.venv\Scripts\python.exe -B backend/tests/qa_runtime.py browser tests/budgets.browser.mjs` | 24 budget scenarios passed. |

The first dashboard Chrome run timed out waiting for the KPI cards after a
same-workspace selection cancelled pending queries. The provider now limits
cancellation to changes in organization ID, and the final suite exercised
reselection, organization switching, and logout while both data reads were
pending. It also checked all six roles, one read per authorized resource on
initial load, zero finance requests for restricted roles, independent retries,
and the empty workspace.

The final desktop and mobile captures were visually inspected. Browser checks
found no document overflow at widths of 1440, 390, and 320 pixels.

- Desktop (1440 px) — `C:\Users\Admin\AppData\Local\Temp\fieldops-day13-393aaaf0\day13-dashboard-desktop.png`
- Mobile (390 px) — `C:\Users\Admin\AppData\Local\Temp\fieldops-day13-393aaaf0\day13-dashboard-mobile.png`

## Manual review

1. Start the API and Vite with the standard local setup from the root README.
   The dashboard needs the existing Day 12 migration. Open `/dashboard` with an
   existing active membership or run the isolated browser suite with synthetic
   accounts and records.
2. Compare the four KPI cards with Events, Participants, Tasks and Inventory.
   Follow an event or overdue task link and confirm it opens the relevant event
   or task section. Compare the attendance numerator and denominator with the
   registration and check-in records.
3. Compare the Owner, Admin, or Treasurer's currency rows with Budget Management.
   In a Member, Viewer, or Logistics session, confirm the panel is absent and
   the Network tab shows no request to `/api/v1/finance/summary`.
4. Switch between two workspaces and inspect the empty-workspace states. Repeat
   with throttling enabled to make loading and late responses easier to see.
   Use a narrow mobile viewport and follow links through the existing navigation.
5. For isolated reproduction, run `qa_runtime.py start`, `migrate`, the browser
   command in the verification table, then `stop` through the backend virtualenv.
   The runner verifies the database identity before creating synthetic fixtures.

## Limits and Day 14

The dashboard provides current-state counts and previews. It has no historical
time series, filters, or exported reports. Totals and previews are read through
separate statements under PostgreSQL's default isolation, so concurrent writes
can briefly make their results differ. Finance is fetched independently and can
reflect a different instant. The attendance policy works with current event and
check-in fields, which do not have a separate finalized attendance-session record.
Use date filters and an explicit attendance finalization policy for historical
reporting. Profile the existing aggregate queries on larger synthetic datasets
before adding indexes or materialized aggregates.

## Git state

`main` remains at `bb9028e` and tracks `origin/main`. The Day 13 changes
are local and unstaged. `git -c core.safecrlf=false diff --check` passed.
