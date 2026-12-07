# FieldOps Pro · Day 13.5 UI redesign

6–7 December 2026 · Baseline `d2ef47a` on `main`

## Executive summary

FieldOps Pro now uses one visual system from sign-in through field operations and finance. A denser overview brings the next event, overdue work, attendance and stock warnings into view alongside the four existing KPIs. Navigation remembers the desktop sidebar state, financial figures remain separate by currency, and Light, Dark and System work on public and signed-in screens.

## Visual review

The images below are actual application viewports. They were taken against disposable PostgreSQL using the same synthetic Cedar field team fixture recipe in each run. Unique organization suffixes and times differ between runs. Desktop images are 1440 × 960. Mobile images are 390 × 844. No development records appear in the gallery.

| Screen | Day 13 | Day 13.5 |
| --- | --- | --- |
| Sign in | [Before](qa/day-13.5/before/login.png) | [After](qa/day-13.5/after/login.png) |
| Overview, light | [Before](qa/day-13.5/before/overview-light.png) | [After](qa/day-13.5/after/overview-light.png) |
| Overview, dark | No dark theme in the baseline | [After](qa/day-13.5/after/overview-dark.png) |
| Event list | [Before](qa/day-13.5/before/events.png) | [After](qa/day-13.5/after/events.png) |
| Participant directory | [Before](qa/day-13.5/before/participants.png) | [After](qa/day-13.5/after/participants.png) |
| Event tasks | [Before](qa/day-13.5/before/tasks.png) | [After](qa/day-13.5/after/tasks.png) |
| Inventory | [Before](qa/day-13.5/before/inventory.png) | [After](qa/day-13.5/after/inventory.png) |
| Budget management | [Before](qa/day-13.5/before/budgets.png) | [After](qa/day-13.5/after/budgets.png) |
| Organization settings | [Before](qa/day-13.5/before/settings.png) | [After](qa/day-13.5/after/settings.png) |
| Mobile overview | [Before](qa/day-13.5/before/mobile-overview.png) | [After](qa/day-13.5/after/mobile-overview.png) |
| Mobile navigation | [Before](qa/day-13.5/before/mobile-navigation.png) | [After](qa/day-13.5/after/mobile-navigation.png) |

Compare the two light overview images first. The KPI strip uses one aligned row at desktop width and two columns on a phone. The task legend lists counts beside every swatch. Overdue is shown separately because it can overlap the unfinished statuses. Scroll below the operational panels for per-currency totals and service status. The budget gallery image shows the dedicated financial workspace.

## Design direction and audit

The Day 13 starting point already had functioning route guards, organization and session isolation, form validation, confirmation dialogs and analytics. The audit covered the React shell, Tailwind v4 styles, shared controls, operational routes, tests and the [inventory](day-11-inventory-final-report.md), [finance](day-12-budget-final-report.md) and [analytics](day-13-analytics-final-report.md) reports. The main issues were repeated light-only palette utilities, tall individual cards, muted separation between primary and secondary information, and navigation that consumed space on narrower screens.

The visual direction draws on [Linear's navigation hierarchy](https://linear.app/now/behind-the-latest-design-refresh), [Vercel's typography](https://vercel.com/geist/introduction) and [shadcn/ui's dashboard composition](https://ui.shadcn.com/blocks/dashboard). FieldOps uses its own layered geometric mark, a compact wordmark and an indigo action color. The brand mark doubles as the favicon and remains recognizable in the collapsed rail.

## Design system and architecture

| Token or dimension | Light | Dark |
| --- | --- | --- |
| Canvas / card | `#FAFBFC` / `#FFFFFF` | `#111318` / `#191C23` |
| Sidebar / divider | `#F4F5F8` / `#DFE3EB` | `#15171D` / `#343945` |
| Primary / secondary text | `#192230` / `#576476` | `#F1F3F8` / `#A4ADBD` |
| Accent text / primary button | `#5042C5` / `#5045CF` | `#B0AAFF` / `#6153CB` |
| Input border | `#808B9B` | `#687386` |
| Success / warning text | `#186247` / `#824B0A` | `#8CD9B1` / `#F2C272` |
| Danger / information text | `#A7283E` / `#20559A` | `#FFABB6` / `#A5CAFF` |

- Tailwind semantic utilities resolve to custom properties in `frontend/src/index.css`. Form controls, badges, confirmations, validation messages, chart fills, hover and selected states share these definitions. Labels accompany statuses.
- The font stack prefers locally installed Geist Sans and Inter, followed by platform fonts. Financial figures, time and statistics use tabular numerals. Most body copy is 14 px. Metadata is typically 12–13 px and the desktop KPI is 30 px. Panels have thin borders and restrained corners.
- Existing React components own buttons, cards, page headings, fields, labels, error/retry, busy and empty states. AuthFrame, Brand, ThemeSelect and AccountMenu handle repeated public and signed-in patterns. The router, query providers, form library and existing Lucide icons remain in place. No package or font dependency was added. The package manifest change registers the new tests.
- A same-origin script applies the saved preference before the React application mounts. System follows device changes while the page is open. Unavailable or invalid storage falls back to System on startup. The appearance keys contain only `fieldops.theme` and `fieldops.sidebar` preferences. They are separate from account identity and session handling.
- The desktop rail measures 228 px expanded and 68 px collapsed. It contains grouped navigation and a named collapse control. The workspace selector moves to the top bar on smaller screens or when collapsed, without duplicating its options. The account button exposes identity, role and sign-out. Mobile navigation moves focus into the drawer, contains Tab, closes on Escape or link activation and restores focus.

## Page-by-page changes

| Area | Result |
| --- | --- |
| Login and signup | Shared branded form, theme selector, visible labels and inline validation. Existing sign-in and registration flows carry on through onboarding. |
| Organization onboarding | Workspace selection, organization discovery, duplicate-name disambiguation, custom organization types, country picker, creation and join requests share the palette and form styles. |
| Overview | Four linked KPIs, event schedule, task distribution with a text legend, overdue drill-through, attendance qualifiers, stock warnings, currency summaries and service status. Empty, loading and failure states remain distinct. |
| Events | Date tiles, compact rows and status labels make schedules easier to scan. Search, lifecycle filters, pagination, detail links, registration, attendance and linked tasks remain available. |
| Participants | Directory rows group names and supporting metadata. Profiles, create, bulk selection, import previews, duplicate warnings and apply controls share the updated styles. |
| Tasks | Event selector and search, status and priority filters precede the task rows. Rows show due and overdue text, assignments, editing and authorized status controls. |
| Inventory | Stock metrics and equipment rows emphasize available and minimum quantities, with text badges for warnings. Categories, locations, movement forms, history, archive and restore retain their safeguards. |
| Budgets | Each currency has a separate summary. Planned spending, income, expenses, remaining budget and net cash are labelled individually. Entries, corrections, void confirmations, archive/restore and history retain their workflows. |
| Management and notifications | Profile, members, join approvals, archive confirmation, notices and read/unread states use shared surfaces and status colors. Account details and sign-out are available from the header avatar. |

The spending meter is presentation-only. It compares the exact two-place API amounts as integer minor units. A zero plan has its own text, overspending is labelled and fill is capped at 100%. Whole-percent fill rounds down, and a positive amount below 1% is labelled “<1%”. Displayed currency values still use the existing formatter.

## Regression results

| Check | Result |
| --- | --- |
| Production build | Passed, including TypeScript and the Vite production bundle |
| ESLint | Passed |
| Frontend unit and contract tests | 142 passed, 0 failed, 0 skipped. The Day 13 baseline was 137. |
| Backend suite | 193 passed in 510.370 seconds against disposable PostgreSQL |
| Chrome, operational workflows | 18 passed |
| Chrome, onboarding | 12 passed |
| Chrome, organization and notification improvements | 8 passed |
| Chrome, inventory | 20 passed |
| Chrome, budgets | 24 passed |
| Chrome, analytics | 12 passed |
| Established Chrome scenarios | 94 passed across the six suites. Visual assertions run in addition to this count. |

The five added unit tests cover pre-render theme selection, storage and OS fallbacks, and three financial meter cases. The visual check exercises Light, Dark and System, persistence after reload, collapsed navigation, drawer and account focus, dark panel backgrounds and document widths. Browser tests that previously looked for sign-out or the account identity inline now open the account menu first. Numeric, authorization, identity and session assertions remain active. During verification, some runs reached the original 30-second API startup deadline before obtaining a health response. The analytics and budgets harnesses now allow 120 seconds and report a separate readiness error. They still require the exact disposable database identity and PostgreSQL type before fixture creation.

One onboarding run also timed out waiting for the approved application's Open organization button. A separate run exercised the same approval, workspace switch and session assertions and passed all 12 scenarios without changes to the application or that test. The cause of the intermittent wait was not established.

## Accessibility and responsive review

The review included 320, 390, 768, 1024 and 1440 px widths, checked for document overflow. The mobile drawer makes page content inert while open. Keyboard checks include Escape, focus return, and cycling within the drawer. Shared CSS provides visible focus and honors reduced-motion preferences. Wide tabular data has local scrolling where needed. Visual inspection led to aligned mobile KPI values, more compact currency summaries, and a stronger light-theme input border.

Calculated contrast for selected token pairs is shown below. Values are relative luminance ratios rounded to two decimals.

| Pair | Light | Dark |
| --- | ---: | ---: |
| Primary text on canvas | 15.44 | 16.74 |
| Muted text on card | 6.02 | 7.54 |
| Selected accent on tint | 5.96 | 6.29 |
| White button text on primary | 6.79 | 5.82 |
| Control border on card | 3.45 | 3.56 |
| Success / warning / danger text on matching soft fill | 6.39 / 6.35 / 5.97 | 7.61 / 8.06 / 7.58 |

## Security, data and limits

- No backend files, schema migrations, role definitions, financial formulas, API contracts, credentials, development environment settings or development database volumes were changed for the redesign. All automated data writes used a disposable PostgreSQL database behind the repository's QA guard. After testing, the guard removed its labelled disposable container and temporary runtime state.
- Owner, Treasurer and Admin retain access to financial summaries. Browser network assertions verify that restricted roles issue no finance reads. The existing tests also exercise cancellation across workspace changes and session replacement, including delayed responses from a previous Owner session.
- No production data or historical trends were generated. The gallery is synthetic. Visual tests covered desktop Chrome and emulated mobile viewports. Physical touch hardware, other browser engines and assistive technologies were not independently tested. The contrast figures cover selected tokens. This is not a formal WCAG certification.
- Typography may differ by device because there is no downloaded font. The gallery captures selected viewports and states. The browser suites cover additional forms and protected workflows beyond those screenshots.

## Manual review

1. Open the before/after overview pair and switch between the two mobile images. For a live read-only review, follow the [frontend startup guide](../frontend/README.md#run-locally) and sign in with an existing account. No seed, migration or credential change is needed for this redesign.
2. Select Light, Dark, then System. Reload and compare the result. Collapse and expand the desktop rail, then use the avatar to check the current identity and role.
3. At 390 px and 320 px, open navigation, cycle focus with Tab and Shift+Tab, press Escape and reopen it to follow a link. Check the dashboard, directory, stock and budget views for page-level sideways scrolling.
4. Follow the dashboard links into an event, its tasks and inventory warnings. Compare the currency summaries in Overview and Budgets. If using a restricted test account, verify the Budgets entry and financial summary are absent.
5. Perform any write, correction, void, archive or restoration review only with disposable fixtures. The following is the reproducible test sequence, run from the repository root in PowerShell with the installed dependencies and Docker available. Existing migrations are applied only inside the disposable runtime.

```powershell
$qa = '.\backend\.venv\Scripts\python.exe'
& $qa -B backend/tests/qa_runtime.py start
& $qa -B backend/tests/qa_runtime.py migrate
& $qa -B backend/tests/qa_runtime.py test 'test_*.py'
Push-Location frontend
npm run build
npm run lint
npm test
Pop-Location
foreach ($suite in 'day9','onboarding','qa-improvements','inventory','budgets') {
  & $qa -B backend/tests/qa_runtime.py browser "tests/$suite.browser.mjs"
}
$env:FIELDOPS_UI_CAPTURE = 'after'
& $qa -B backend/tests/qa_runtime.py browser tests/analytics.browser.mjs
Remove-Item Env:FIELDOPS_UI_CAPTURE
& $qa -B backend/tests/qa_runtime.py stop
```

The capture step refreshes the after gallery on disk. The before images were captured from the original build before restyling.

## File inventory and Git state

The project began from a clean `main` at `d2ef47a`, tracking `origin/main`. The redesign is in the working tree for review. Nothing was staged, committed, pushed, submitted as a pull request or deployed.

The 21 new PNG files are listed individually in the gallery. The other nine additions are this report, `appearance.js`, `AccountMenu.tsx`, `AuthFrame.tsx`, `Brand.tsx`, `ThemeSelect.tsx`, `SpendingMeter.tsx`, `redesign.test.mjs` and `ui-review.mjs`. The table includes those additions and the 65 modified files.

| Directory | Files |
| --- | --- |
| `(root)` | `README.md` |
| `docs/` | `architecture.md`, `day-13.5-ui-ux-redesign-final-report.md` |
| `frontend/` | `README.md`, `index.html`, `package.json` |
| `frontend/public/` | `appearance.js`, `favicon.svg` |
| `frontend/src/` | `index.css` |
| `frontend/src/components/layout/` | `AccountMenu.tsx`, `AppLayout.tsx` |
| `frontend/src/components/ui/` | `AuthFrame.tsx`, `Brand.tsx`, `ConfirmationDialog.tsx`, `CountrySelect.tsx`, `ThemeSelect.tsx`, `index.tsx`, `styles.ts` |
| `frontend/src/features/analytics/` | `AnalyticsOverview.tsx`, `FinancialOverview.tsx` |
| `frontend/src/features/budgets/` | `BudgetHistory.tsx`, `FinanceForms.tsx`, `SpendingMeter.tsx` |
| `frontend/src/features/events/` | `EventList.tsx`, `EventPicker.tsx`, `EventStatusActions.tsx` |
| `frontend/src/features/inventory/` | `InventoryAssignmentFields.tsx`, `InventoryItemForm.tsx`, `InventoryMovementsPanel.tsx`, `InventoryTaxonomyForm.tsx`, `InventoryTaxonomyPanel.tsx` |
| `frontend/src/features/notifications/` | `NotificationBell.tsx` |
| `frontend/src/features/onboarding/` | `CreateOrganizationForm.tsx`, `JoinOrganizationPanel.tsx`, `MyJoinRequests.tsx`, `OrganizationMatchList.tsx` |
| `frontend/src/features/organizations/` | `OrganizationGate.tsx` |
| `frontend/src/features/organizations/admin/` | `JoinRequestsPanel.tsx`, `MembersPanel.tsx`, `OrganizationArchivePanel.tsx`, `OrganizationProfilePanel.tsx` |
| `frontend/src/features/participants/` | `ParticipantCreateForm.tsx` |
| `frontend/src/features/participants/import/` | `ImportPreviewTable.tsx`, `ParticipantImportPanel.tsx` |
| `frontend/src/features/registrations/` | `BulkParticipantChecklist.tsx`, `EventRegistrations.tsx`, `ParticipantRegistrationLookup.tsx`, `RegistrationCreateForm.tsx`, `RegistrationInfo.tsx` |
| `frontend/src/features/tasks/` | `EventTasks.tsx`, `TaskAssignments.tsx`, `TaskCard.tsx`, `TaskForm.tsx` |
| `frontend/src/pages/` | `BudgetsPage.tsx`, `CreateEventPage.tsx`, `DashboardPage.tsx`, `EventDetailPage.tsx`, `EventsPage.tsx`, `InventoryPage.tsx`, `LoginPage.tsx`, `OnboardingPage.tsx`, `OrganizationSettingsPage.tsx`, `ParticipantDetailPage.tsx`, `ParticipantsPage.tsx`, `SignupPage.tsx`, `TasksPage.tsx` |
| `frontend/tests/` | `analytics.browser.mjs`, `budgets.browser.mjs`, `day9.browser.mjs`, `inventory.browser.mjs`, `onboarding.browser.mjs`, `qa-improvements.browser.mjs`, `redesign.test.mjs`, `ui-review.mjs` |
