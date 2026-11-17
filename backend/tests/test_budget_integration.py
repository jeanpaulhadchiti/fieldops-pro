"""Financial HTTP acceptance against safety-verified disposable PostgreSQL only.

Real registration, JWT authentication and membership checks are used throughout.
The shared harness verifies database identity before creating synthetic fixtures.
"""
import json
import threading
import unittest
import uuid
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal

import httpx
from sqlalchemy import create_engine, text

import test_day9_integration as day9
import test_onboarding_integration as onboarding


BASE = "/api/v1/finance"
BUDGETS = BASE + "/budgets"
ENTRIES = BASE + "/entries"


class BudgetPostgreSQLIntegration(unittest.TestCase):
    setUpClass = classmethod(day9.Day9PostgreSQLIntegration.setUpClass.__func__)
    shutdown_server = classmethod(day9.Day9PostgreSQLIntegration.shutdown_server.__func__)
    expect = classmethod(day9.Day9PostgreSQLIntegration.expect.__func__)
    actor = onboarding.OnboardingPostgreSQLIntegration.actor
    call = onboarding.OnboardingPostgreSQLIntegration.call
    workspace = onboarding.OnboardingPostgreSQLIntegration.workspace

    def scope(self, path, org):
        return path + f"?organization_id={org['id']}"

    def budget_payload(self, org, **changes):
        return {"organization_id": org["id"], "operation_id": str(uuid.uuid4()),
                "name": "Field activity " + uuid.uuid4().hex[:8], "currency": "USD",
                "planned_amount": "100.00", "event_id": None, **changes}

    def budget(self, owner, org, expected=201, **changes):
        return self.call(owner, "POST", BUDGETS, self.budget_payload(org, **changes), expected)

    def entry_payload(self, org, budget, **changes):
        return {"organization_id": org["id"], "operation_id": str(uuid.uuid4()),
                "budget_id": budget["id"], "kind": "expense", "category": "Transport",
                "description": "Bus hire", "amount": "10.00", "occurred_on": "2026-11-11", **changes}

    def entry(self, owner, org, budget, expected=201, **changes):
        return self.call(owner, "POST", ENTRIES, self.entry_payload(org, budget, **changes), expected)

    def mutation(self, row, **changes):
        return {"operation_id": str(uuid.uuid4()), "expected_version": row["version"],
                "reason": "Correcting verified source documents", **changes}

    def get_budget(self, owner, org, row):
        return self.call(owner, "GET", self.scope(f"{BUDGETS}/{row['id']}", org))

    def history(self, owner, org, budget):
        return self.call(owner, "GET", self.scope(f"{BUDGETS}/{budget['id']}/history", org))

    def finance_summary(self, owner, org):
        return self.call(owner, "GET", self.scope(BASE + "/summary", org))

    def add_member(self, owner, org, role):
        actor = self.actor()
        self.call(owner, "POST", f"/organizations/{org['id']}/members",
                  {"email": actor["email"], "role": role}, 201)
        return actor

    def activity(self, owner, org):
        return self.call(owner, "POST", "/api/v1/events", {
            "organization_id": org["id"], "title": "Budget activity " + uuid.uuid4().hex[:8],
            "start_at": "2027-01-05T09:00:00+02:00", "end_at": "2027-01-05T17:00:00+02:00",
        }, 201)

    def race(self, jobs):
        barrier = threading.Barrier(len(jobs))

        def invoke(job):
            actor, method, path, body = job
            with httpx.Client(base_url=self.client.base_url, timeout=30, trust_env=False) as client:
                barrier.wait(timeout=10)
                return client.request(method, path, json=body,
                                      headers={"Authorization": f"Bearer {actor['token']}"})

        with ThreadPoolExecutor(max_workers=len(jobs)) as pool:
            return list(pool.map(invoke, jobs))

    def test_event_and_general_budgets_income_expense_exact_decimal_totals(self):
        owner, org = self.workspace()
        event = self.activity(owner, org)
        general = self.budget(owner, org, planned_amount="10.00")
        budget = self.budget(owner, org, event_id=event["id"], planned_amount="0.30")
        for amount in ("0.10", "0.20"):
            saved = self.entry(owner, org, budget, amount=amount)
            self.assertEqual((saved["organization_id"], saved["event_id"], saved["currency"]),
                             (org["id"], event["id"], "USD"))
            self.assertEqual(saved["created_by"], owner["id"])
        self.entry(owner, org, budget, kind="income", amount="0.50", category="Donations")
        self.entry(owner, org, general, amount="1.25")
        detail = self.get_budget(owner, org, budget)
        self.assertEqual({key: Decimal(detail[key]) for key in ("planned_amount", "spent", "income", "remaining", "net")},
                         {"planned_amount": Decimal("0.30"), "spent": Decimal("0.30"), "income": Decimal("0.50"),
                          "remaining": Decimal("0.00"), "net": Decimal("0.20")})
        totals = self.finance_summary(owner, org)
        self.assertEqual(len(totals), 1)
        self.assertEqual(totals[0]["currency"], "USD")
        self.assertEqual(Decimal(totals[0]["spent"]), Decimal("1.55"))
        self.assertEqual(Decimal(totals[0]["remaining"]), Decimal("8.75"))
        self.assertEqual(Decimal(totals[0]["net"]), Decimal("-1.05"))

    def test_overbudget_is_explicit_negative_remaining_not_silently_clamped(self):
        owner, org = self.workspace()
        budget = self.budget(owner, org, planned_amount="0")
        self.entry(owner, org, budget, amount="0.01")
        detail = self.get_budget(owner, org, budget)
        self.assertEqual(Decimal(detail["remaining"]), Decimal("-0.01"))
        self.assertEqual(Decimal(detail["net"]), Decimal("-0.01"))

    def test_budget_and_entry_edits_void_and_archive_preserve_audit_history(self):
        owner, org = self.workspace()
        budget = self.budget(owner, org)
        entry = self.entry(owner, org, budget)
        budget_path = self.scope(f"{BUDGETS}/{budget['id']}", org)
        entry_path = self.scope(f"{ENTRIES}/{entry['id']}", org)
        edited_budget = self.call(owner, "PATCH", budget_path, self.mutation(budget, name="Revised allocation", planned_amount="125.25"))
        self.assertEqual(edited_budget["version"], budget["version"] + 1)
        edited_entry = self.call(owner, "PATCH", entry_path, self.mutation(entry, amount="12.25", description="Corrected bus hire", category="Travel", occurred_on="2026-11-10"))
        self.assertEqual(edited_entry["version"], entry["version"] + 1)
        self.assertEqual(Decimal(self.get_budget(owner, org, budget)["spent"]), Decimal("12.25"))
        voided = self.call(owner, "POST", self.scope(f"{ENTRIES}/{entry['id']}/void", org), self.mutation(edited_entry))
        self.assertEqual(voided["status"], "void")
        self.assertEqual(Decimal(self.get_budget(owner, org, budget)["spent"]), Decimal("0"))
        self.assertEqual(self.call(owner, "GET", entry_path)["amount"], edited_entry["amount"])
        self.call(owner, "PATCH", entry_path, self.mutation(voided, amount="9.00"), 409)
        archived = self.call(owner, "POST", self.scope(f"{BUDGETS}/{budget['id']}/archive", org), self.mutation(edited_budget))
        self.assertTrue(archived["archived"])
        restored = self.call(owner, "POST", self.scope(f"{BUDGETS}/{budget['id']}/restore", org), self.mutation(archived))
        self.assertFalse(restored["archived"])
        history = self.history(owner, org, budget)
        self.assertEqual(len(history), 7)
        self.assertTrue(all(row["actor_id"] == owner["id"] and row["budget_id"] == budget["id"] for row in history))
        edits = [row for row in history if row["entry_id"] == entry["id"] and row["before"] is not None]
        self.assertEqual(len(edits), 2)
        self.assertTrue(any(Decimal(row["before"]["amount"]) == Decimal("10") and Decimal(row["after"]["amount"]) == Decimal("12.25") for row in edits))
        for path in (budget_path, entry_path):
            self.call(owner, "DELETE", path, expected=405)
        self.assertEqual(self.history(owner, org, budget), history)

    def test_currency_groups_never_combine_values_and_immutable_currency_is_rejected(self):
        owner, org = self.workspace()
        budgets = []
        for currency in ("USD", "EUR", "GBP", "LBP"):
            budget = self.budget(owner, org, currency=currency, planned_amount="100")
            budgets.append(budget)
            self.entry(owner, org, budget, amount="0.01")
        summaries = self.finance_summary(owner, org)
        self.assertEqual({row["currency"] for row in summaries}, {"USD", "EUR", "GBP", "LBP"})
        for row in summaries:
            self.assertEqual(Decimal(row["planned_amount"]), Decimal("100"))
            self.assertEqual(Decimal(row["spent"]), Decimal("0.01"))
        self.call(owner, "PATCH", self.scope(f"{BUDGETS}/{budgets[0]['id']}", org), self.mutation(budgets[0], currency="EUR"), 422)
        for currency in ("JPY", "usd", "US", "USDD", "", None):
            with self.subTest(currency=currency):
                self.budget(owner, org, currency=currency, expected=422)

    def test_all_financial_read_and_write_roles_are_enforced(self):
        owner, org = self.workspace()
        budget = self.budget(owner, org)
        entry = self.entry(owner, org, budget)
        reads = [self.scope(BUDGETS, org), self.scope(f"{BUDGETS}/{budget['id']}", org),
                 self.scope(ENTRIES, org), self.scope(f"{ENTRIES}/{entry['id']}", org),
                 self.scope(f"{BUDGETS}/{budget['id']}/history", org), self.scope(BASE + "/summary", org)]
        for role in ("Admin", "Treasurer", "Member", "Viewer", "Logistics"):
            with self.subTest(role=role):
                actor = self.add_member(owner, org, role)
                for path in reads:
                    self.call(actor, "GET", path, expected=200 if role in ("Admin", "Treasurer") else 403)
                if role == "Treasurer":
                    made = self.budget(actor, org)
                    saved = self.entry(actor, org, made)
                    self.call(actor, "PATCH", self.scope(f"{ENTRIES}/{saved['id']}", org), self.mutation(saved, amount="2"))
                    self.assertTrue(any(row["actor_id"] == actor["id"] for row in self.history(owner, org, made)))
                else:
                    self.budget(actor, org, expected=403)
                    self.entry(actor, org, budget, expected=403)
                    self.call(actor, "PATCH", self.scope(f"{BUDGETS}/{budget['id']}", org), self.mutation(budget, name="Forbidden"), 403)
                    self.call(actor, "PATCH", self.scope(f"{ENTRIES}/{entry['id']}", org), self.mutation(entry, amount="2"), 403)
                    self.call(actor, "POST", self.scope(f"{BUDGETS}/{budget['id']}/archive", org), self.mutation(budget), 403)
                    self.call(actor, "POST", self.scope(f"{BUDGETS}/{budget['id']}/restore", org), self.mutation(budget), 403)
                    self.call(actor, "POST", self.scope(f"{ENTRIES}/{entry['id']}/void", org), self.mutation(entry), 403)

    def test_authentication_unknown_organization_and_cross_tenant_resources_are_hidden(self):
        owner, org = self.workspace()
        outsider, other = self.workspace()
        budget = self.budget(owner, org)
        entry = self.entry(owner, org, budget)
        for path in (self.scope(BUDGETS, org), self.scope(ENTRIES, org), self.scope(BASE + "/summary", org)):
            self.call(None, "GET", path, expected=401)
            self.call(outsider, "GET", path, expected=404)
        self.budget(None, org, expected=401)
        self.budget(outsider, org, expected=404)
        for resource in (f"{BUDGETS}/{budget['id']}", f"{ENTRIES}/{entry['id']}", f"{BUDGETS}/{budget['id']}/history"):
            self.call(outsider, "GET", self.scope(resource, other), expected=404)
        self.entry(outsider, other, budget, expected=404)
        self.call(outsider, "PATCH", self.scope(f"{BUDGETS}/{budget['id']}", other), self.mutation(budget, name="Foreign"), 404)
        self.call(outsider, "PATCH", self.scope(f"{ENTRIES}/{entry['id']}", other), self.mutation(entry, amount="2"), 404)
        self.call(outsider, "POST", self.scope(f"{BUDGETS}/{budget['id']}/archive", other), self.mutation(budget), 404)
        self.call(outsider, "POST", self.scope(f"{ENTRIES}/{entry['id']}/void", other), self.mutation(entry), 404)
        self.call(owner, "GET", self.scope(BUDGETS, {"id": str(uuid.uuid4())}), expected=404)

    def test_inactive_and_legacy_lowercase_memberships_do_not_grant_financial_access(self):
        for column, value, expected in (("status", "inactive", 404), ("role", "owner", 403)):
            owner, org = self.workspace()
            budget = self.budget(owner, org)
            engine = create_engine(self.database_url)
            try:
                with engine.begin() as connection:
                    self.assertEqual(connection.scalar(text("SELECT current_database()")), self.database_url.database)
                    connection.execute(text(f"UPDATE memberships SET {column}=:value WHERE organization_id=:org AND user_id=:user"),
                                       {"value": value, "org": uuid.UUID(org["id"]), "user": uuid.UUID(owner["id"])})
                self.call(owner, "GET", self.scope(BUDGETS, org), expected=expected)
                self.entry(owner, org, budget, expected=expected)
            finally:
                engine.dispose()

    def test_event_association_and_immutable_entry_scope_cannot_be_forged(self):
        owner, org = self.workspace()
        foreign_owner, foreign = self.workspace()
        event = self.activity(owner, org)
        foreign_event = self.activity(foreign_owner, foreign)
        self.budget(owner, org, event_id=foreign_event["id"], expected=404)
        self.budget(owner, org, event_id=str(uuid.uuid4()), expected=404)
        budget = self.budget(owner, org, event_id=event["id"])
        other_budget = self.budget(owner, org)
        entry = self.entry(owner, org, budget)
        for overrides in ({"currency": "EUR"}, {"event_id": foreign_event["id"]}, {"created_by": foreign_owner["id"]}):
            self.entry(owner, org, budget, expected=422, **overrides)
        for overrides in ({"budget_id": other_budget["id"]}, {"kind": "income"}, {"event_id": None}, {"currency": "EUR"}, {"organization_id": foreign["id"]}):
            self.call(owner, "PATCH", self.scope(f"{ENTRIES}/{entry['id']}", org), self.mutation(entry, **overrides), 422)
        self.call(owner, "PATCH", self.scope(f"{BUDGETS}/{budget['id']}", org), self.mutation(budget, event_id=None), 422)
        self.assertEqual(self.call(owner, "GET", self.scope(f"{ENTRIES}/{entry['id']}", org))["event_id"], event["id"])

    def test_invalid_nonfinite_numeric_and_overprecise_amounts_never_write(self):
        owner, org = self.workspace()
        budget = self.budget(owner, org)
        before = self.history(owner, org, budget)
        invalid = [None, True, False, 1, 1.25, "", " ", "NaN", "sNaN", "Infinity", "-Infinity", "inf",
                   "1e2", "1E-2", "0.001", "1.000", "-1", "-0", "+1", "1000000000000", "1,000", "1_000", "0x10"]
        for amount in invalid:
            with self.subTest(amount=repr(amount)):
                self.budget(owner, org, planned_amount=amount, expected=422)
                self.entry(owner, org, budget, amount=amount, expected=422)
        for amount in ("0", "0.00"):
            self.entry(owner, org, budget, amount=amount, expected=422)
        for literal in ("NaN", "Infinity", "-Infinity"):
            body = json.dumps(self.entry_payload(org, budget)).replace('"10.00"', literal)
            response = self.client.post(ENTRIES, content=body, headers={"Authorization": f"Bearer {owner['token']}", "Content-Type": "application/json"})
            self.assertEqual(response.status_code, 422, response.text[:300])
        self.assertEqual(self.history(owner, org, budget), before)
        self.assertEqual(self.call(owner, "GET", self.scope(ENTRIES, org)), [])

    def test_maximum_amount_and_aggregate_beyond_single_record_capacity_remain_exact(self):
        owner, org = self.workspace()
        budget = self.budget(owner, org, planned_amount="999999999999.99")
        for _ in range(2):
            self.entry(owner, org, budget, amount="999999999999.99")
        detail = self.get_budget(owner, org, budget)
        self.assertEqual(Decimal(detail["spent"]), Decimal("1999999999999.98"))
        self.assertEqual(Decimal(detail["remaining"]), Decimal("-999999999999.99"))

    def test_invalid_text_dates_kind_versions_and_required_operation_ids(self):
        owner, org = self.workspace()
        budget = self.budget(owner, org)
        for changes in ({"name": " "}, {"name": "bad\x00name"}, {"name": "x" * 201}, {"operation_id": "bad"}, {"event_id": "bad"}):
            self.budget(owner, org, expected=422, **changes)
        for changes in ({"description": " "}, {"description": "bad\x00text"}, {"category": " "}, {"category": "x" * 101},
                        {"kind": "refund"}, {"occurred_on": "2026-02-30"}, {"occurred_on": "not-date"}, {"operation_id": None}):
            self.entry(owner, org, budget, expected=422, **changes)
        missing = self.budget_payload(org)
        del missing["operation_id"]
        self.call(owner, "POST", BUDGETS, missing, 422)
        path = self.scope(f"{BUDGETS}/{budget['id']}", org)
        for changes in ({"reason": " "}, {"reason": "x\x00y"}, {"expected_version": 0}, {"expected_version": None}, {"expected_version": True}):
            self.call(owner, "PATCH", path, self.mutation(budget, name="Changed", **changes), 422)
        missing_version = self.mutation(budget, name="Changed")
        del missing_version["expected_version"]
        self.call(owner, "PATCH", path, missing_version, 422)

    def test_duplicate_creation_replays_original_response_and_payload_or_actor_reuse_conflicts(self):
        owner, org = self.workspace()
        treasurer = self.add_member(owner, org, "Treasurer")
        payload = self.budget_payload(org)
        budget = self.call(owner, "POST", BUDGETS, payload, 201)
        self.assertEqual(self.call(owner, "POST", BUDGETS, payload, 201), budget)
        self.call(owner, "POST", BUDGETS, {**payload, "planned_amount": "101.00"}, 409)
        self.call(treasurer, "POST", BUDGETS, payload, 409)
        body = self.entry_payload(org, budget)
        entry = self.call(owner, "POST", ENTRIES, body, 201)
        self.assertEqual(self.call(owner, "POST", ENTRIES, body, 201), entry)
        self.call(owner, "POST", ENTRIES, {**body, "description": "Different receipt"}, 409)
        self.entry(owner, org, budget, operation_id=payload["operation_id"], expected=409)
        self.assertEqual(len(self.call(owner, "GET", self.scope(BUDGETS, org))), 1)
        self.assertEqual(len(self.call(owner, "GET", self.scope(ENTRIES, org))), 1)
        self.assertEqual(len(self.history(owner, org, budget)), 2)

    def test_concurrent_duplicate_budget_and_entry_requests_have_one_effect(self):
        owner, org = self.workspace()
        payload = self.budget_payload(org)
        responses = self.race([(owner, "POST", BUDGETS, payload)] * 2)
        self.assertEqual([r.status_code for r in responses], [201, 201])
        self.assertEqual(responses[0].json(), responses[1].json())
        budget = responses[0].json()
        body = self.entry_payload(org, budget, amount="0.10")
        responses = self.race([(owner, "POST", ENTRIES, body)] * 2)
        self.assertEqual([r.status_code for r in responses], [201, 201])
        self.assertEqual(responses[0].json(), responses[1].json())
        self.assertEqual(Decimal(self.get_budget(owner, org, budget)["spent"]), Decimal("0.10"))
        self.assertEqual(len(self.history(owner, org, budget)), 2)

    def test_update_retry_replays_original_result_after_further_edit_and_stale_edit_conflicts(self):
        owner, org = self.workspace()
        budget = self.budget(owner, org)
        path = self.scope(f"{BUDGETS}/{budget['id']}", org)
        payload = self.mutation(budget, planned_amount="125.25")
        edited = self.call(owner, "PATCH", path, payload)
        latest = self.call(owner, "PATCH", path, self.mutation(edited, planned_amount="150.50"))
        self.assertEqual(self.call(owner, "PATCH", path, payload), edited)
        self.call(owner, "PATCH", path, self.mutation(budget, planned_amount="175"), 409)
        self.assertEqual(self.get_budget(owner, org, budget), latest)
        self.assertEqual(len(self.history(owner, org, budget)), 3)

    def test_concurrent_edits_reject_lost_update_and_void_retry_has_one_effect(self):
        owner, org = self.workspace()
        budget = self.budget(owner, org)
        entry = self.entry(owner, org, budget)
        path = self.scope(f"{ENTRIES}/{entry['id']}", org)
        responses = self.race([(owner, "PATCH", path, self.mutation(entry, amount=amount)) for amount in ("0.10", "0.20")])
        self.assertEqual(sorted(r.status_code for r in responses), [200, 409])
        updated = next(r.json() for r in responses if r.status_code == 200)
        payload = self.mutation(updated)
        void_path = self.scope(f"{ENTRIES}/{entry['id']}/void", org)
        responses = self.race([(owner, "POST", void_path, payload)] * 2)
        self.assertEqual([r.status_code for r in responses], [200, 200])
        self.assertEqual(responses[0].json(), responses[1].json())
        self.assertEqual(len(self.history(owner, org, budget)), 4)
        self.assertEqual(Decimal(self.get_budget(owner, org, budget)["spent"]), Decimal("0"))

    def test_archived_organization_blocks_all_mutations_but_preserves_financial_reads(self):
        owner, org = self.workspace()
        budget = self.budget(owner, org)
        entry = self.entry(owner, org, budget)
        before = self.history(owner, org, budget)
        self.call(owner, "POST", f"/organizations/{org['id']}/archive", {"confirmation_name": org["name"]})
        self.budget(owner, org, expected=409)
        self.entry(owner, org, budget, expected=409)
        self.call(owner, "PATCH", self.scope(f"{BUDGETS}/{budget['id']}", org), self.mutation(budget, planned_amount="101"), 409)
        self.call(owner, "PATCH", self.scope(f"{ENTRIES}/{entry['id']}", org), self.mutation(entry, amount="12"), 409)
        self.call(owner, "POST", self.scope(f"{ENTRIES}/{entry['id']}/void", org), self.mutation(entry), 409)
        for action in ("archive", "restore"):
            self.call(owner, "POST", self.scope(f"{BUDGETS}/{budget['id']}/{action}", org), self.mutation(budget), 409)
        self.assertEqual(self.history(owner, org, budget), before)
        self.assertEqual(Decimal(self.finance_summary(owner, org)[0]["spent"]), Decimal("10"))
        self.call(owner, "POST", f"/organizations/{org['id']}/restore", {"confirmation_name": org["name"]})
        self.entry(owner, org, budget)

    def test_archived_budget_retains_totals_and_history_and_blocks_new_entries(self):
        owner, org = self.workspace()
        budget = self.budget(owner, org)
        self.entry(owner, org, budget)
        totals = self.finance_summary(owner, org)
        archived = self.call(owner, "POST", self.scope(f"{BUDGETS}/{budget['id']}/archive", org), self.mutation(budget))
        self.entry(owner, org, budget, expected=409)
        self.assertEqual(self.finance_summary(owner, org), totals)
        self.assertEqual(self.call(owner, "GET", self.scope(BUDGETS, org) + "&archived=false"), [])
        self.assertEqual([row["id"] for row in self.call(owner, "GET", self.scope(BUDGETS, org) + "&archived=true")], [budget["id"]])
        self.assertEqual(len(self.history(owner, org, budget)), 3)
        self.call(owner, "POST", self.scope(f"{BUDGETS}/{budget['id']}/restore", org), self.mutation(archived))
        self.entry(owner, org, budget)

    def test_archived_event_blocks_new_spending_but_allows_historical_corrections(self):
        owner, org = self.workspace()
        event = self.activity(owner, org)
        budget = self.budget(owner, org, event_id=event["id"])
        entry = self.entry(owner, org, budget)
        self.call(owner, "PATCH", f"/api/v1/events/{event['id']}/archive")
        self.budget(owner, org, event_id=event["id"], expected=409)
        self.entry(owner, org, budget, expected=409)
        edited = self.call(owner, "PATCH", self.scope(f"{ENTRIES}/{entry['id']}", org), self.mutation(entry, amount="8.25"))
        self.assertEqual(Decimal(self.get_budget(owner, org, budget)["spent"]), Decimal("8.25"))
        self.call(owner, "POST", self.scope(f"{ENTRIES}/{entry['id']}/void", org), self.mutation(edited))
        self.assertEqual(Decimal(self.get_budget(owner, org, budget)["spent"]), Decimal("0"))
        self.assertEqual(len(self.history(owner, org, budget)), 4)

    def test_concurrent_budget_archive_and_entry_creation_are_serialized(self):
        owner, org = self.workspace()
        for _ in range(3):
            budget = self.budget(owner, org)
            responses = self.race([
                (owner, "POST", ENTRIES, self.entry_payload(org, budget)),
                (owner, "POST", self.scope(f"{BUDGETS}/{budget['id']}/archive", org), self.mutation(budget)),
            ])
            self.assertIn(responses[0].status_code, (201, 409), responses[0].text[:300])
            self.assertEqual(responses[1].status_code, 200, responses[1].text[:300])
            self.entry(owner, org, budget, expected=409)
            self.assertEqual(Decimal(self.get_budget(owner, org, budget)["spent"]), Decimal("10") if responses[0].status_code == 201 else Decimal("0"))

    def test_concurrent_organization_archive_and_entry_creation_preserve_write_guard(self):
        owner, org = self.workspace()
        budget = self.budget(owner, org)
        responses = self.race([
            (owner, "POST", ENTRIES, self.entry_payload(org, budget)),
            (owner, "POST", f"/organizations/{org['id']}/archive", {"confirmation_name": org["name"]}),
        ])
        self.assertIn(responses[0].status_code, (201, 409), responses[0].text[:300])
        self.assertEqual(responses[1].status_code, 200, responses[1].text[:300])
        self.entry(owner, org, budget, expected=409)

    def test_filters_pagination_and_audit_do_not_leak_other_scopes(self):
        owner, org = self.workspace()
        event = self.activity(owner, org)
        event_budget = self.budget(owner, org, event_id=event["id"], name="Travel allocation")
        general = self.budget(owner, org, name="Office allocation")
        expenses = [self.entry(owner, org, event_budget, description=f"Travel invoice {i}") for i in range(3)]
        income = self.entry(owner, org, general, kind="income", description="Annual donation")
        voided = self.call(owner, "POST", self.scope(f"{ENTRIES}/{expenses[0]['id']}/void", org), self.mutation(expenses[0]))
        all_rows = self.call(owner, "GET", self.scope(ENTRIES, org))
        first = self.call(owner, "GET", self.scope(ENTRIES, org) + "&limit=2")
        second = self.call(owner, "GET", self.scope(ENTRIES, org) + "&limit=2&offset=2")
        self.assertEqual([r["id"] for r in first + second], [r["id"] for r in all_rows])
        for query, ids in (("kind=income", {income["id"]}), ("status_filter=void", {voided["id"]}),
                           ("search=donation", {income["id"]}), (f"budget_id={event_budget['id']}", {r["id"] for r in expenses}),
                           (f"event_id={event['id']}", {r["id"] for r in expenses})):
            self.assertEqual({r["id"] for r in self.call(owner, "GET", self.scope(ENTRIES, org) + "&" + query)}, ids)
        self.assertEqual([r["id"] for r in self.call(owner, "GET", self.scope(BUDGETS, org) + "&search=Office")], [general["id"]])
        self.assertEqual([r["id"] for r in self.call(owner, "GET", self.scope(BUDGETS, org) + f"&event_id={event['id']}")], [event_budget["id"]])
        history_path = self.scope(f"{BUDGETS}/{event_budget['id']}/history", org)
        history = self.call(owner, "GET", history_path)
        self.assertEqual(self.call(owner, "GET", history_path + "&limit=2&offset=1"), history[1:3])
        for base in (BUDGETS, ENTRIES, f"{BUDGETS}/{event_budget['id']}/history"):
            for invalid in ("limit=0", "limit=101", "offset=-1"):
                self.call(owner, "GET", self.scope(base, org) + "&" + invalid, expected=422)


if __name__ == "__main__":
    unittest.main(verbosity=2)
