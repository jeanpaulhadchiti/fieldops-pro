"""Operations overview acceptance over real HTTP and disposable PostgreSQL."""

from datetime import datetime, timedelta, timezone
from decimal import Decimal
import unittest
from uuid import uuid4

from sqlalchemy import create_engine, text

import test_day9_integration as day9
import test_onboarding_integration as onboarding
import test_budget_integration as budgets


class AnalyticsPostgreSQLIntegration(unittest.TestCase):
    setUpClass = classmethod(day9.Day9PostgreSQLIntegration.setUpClass.__func__)
    shutdown_server = classmethod(day9.Day9PostgreSQLIntegration.shutdown_server.__func__)
    expect = classmethod(day9.Day9PostgreSQLIntegration.expect.__func__)
    call = onboarding.OnboardingPostgreSQLIntegration.call
    workspace = onboarding.OnboardingPostgreSQLIntegration.workspace
    actor = onboarding.OnboardingPostgreSQLIntegration.actor
    add_member = budgets.BudgetPostgreSQLIntegration.add_member
    budget = budgets.BudgetPostgreSQLIntegration.budget
    budget_payload = budgets.BudgetPostgreSQLIntegration.budget_payload

    def setUp(self):
        self.owner, self.org = self.workspace(self.accounts["owner"])
        self.path = f"/api/v1/analytics/overview?organization_id={self.org['id']}"
        self.now = datetime.now(timezone(timedelta(hours=2))).replace(microsecond=0)
        self.engine = create_engine(self.database_url)
        self.addCleanup(self.engine.dispose)

    def overview(self):
        result = self.call(self.owner, "GET", self.path)
        self.assertEqual(result["organization_id"], self.org["id"])
        self.assertIsNotNone(datetime.fromisoformat(result["as_of"]).utcoffset())
        return result

    def event(self, days=2, status="planned", archived=False, organization=None):
        event_id = str(uuid4())
        start = self.now + timedelta(days=days)
        with self.engine.begin() as db:
            db.execute(text("""
                INSERT INTO events (id, organization_id, title, start_at, end_at, status, archived_at)
                VALUES (:id, :org, :title, :start, :end, :status, :archive)
            """), dict(id=event_id, org=(organization or self.org)["id"], title=f"Event {event_id}",
                       start=start, end=start + timedelta(hours=4), status=status,
                       archive=self.now if archived else None))
        return event_id

    def participant(self, organization=None):
        participant_id = str(uuid4())
        with self.engine.begin() as db:
            db.execute(text("INSERT INTO participants (id, organization_id, full_name) VALUES (:id, :org, 'Test participant')"),
                       dict(id=participant_id, org=(organization or self.org)["id"]))
        return participant_id

    def registration(self, event_id, participant_id, status="registered", checked_in=False):
        with self.engine.begin() as db:
            db.execute(text("""
                INSERT INTO registrations (id, event_id, participant_id, status, attended_at)
                VALUES (:id, :event, :person, :status, :attended)
            """), dict(id=str(uuid4()), event=event_id, person=participant_id, status=status,
                       attended=self.now if checked_in else None))

    def task(self, event_id, status, days=None):
        task_id = str(uuid4())
        with self.engine.begin() as db:
            db.execute(text("""
                INSERT INTO tasks (id, event_id, title, status, due_at)
                VALUES (:id, :event, 'Test task', :status, :due)
            """), dict(id=task_id, event=event_id, status=status,
                       due=self.now + timedelta(days=days) if days is not None else None))
        return task_id

    def inventory_item(self, current, minimum, archived=False, organization=None):
        item_id = str(uuid4())
        with self.engine.begin() as db:
            db.execute(text("""
                INSERT INTO inventory_items (id, organization_id, name, current_quantity, minimum_quantity, archived)
                VALUES (:id, :org, :name, :current, :minimum, :archived)
            """), dict(id=item_id, org=(organization or self.org)["id"], name=f"Stock {item_id}",
                       current=Decimal(current), minimum=Decimal(minimum), archived=archived))
        return item_id

    def test_empty_workspace(self):
        result = self.overview()
        self.assertEqual(result["events"], {
            "operational_total": 0, "upcoming": 0,
            "by_status": {"planned": 0, "active": 0, "completed": 0, "cancelled": 0},
            "schedule": [],
        })
        self.assertEqual(result["participation"], {
            "participants": 0, "active_registrations": 0, "attended": 0,
            "attendance_eligible_registrations": 0, "attendance_percentage": None,
        })
        self.assertEqual(result["tasks"], {
            "total": 0, "todo": 0, "in_progress": 0, "done": 0, "overdue": 0,
            "completion_percentage": 0.0, "overdue_tasks": [],
        })
        self.assertEqual(result["inventory"], {
            "active_items": 0, "low_stock": 0, "out_of_stock": 0, "warning_count": 0, "alerts": [],
        })

    def test_event_statuses_and_bounded_upcoming_schedule(self):
        upcoming = [self.event(days=offset) for offset in range(10, 2, -1)]
        active = self.event(days=-1, status="active")
        future_active = self.event(days=1, status="active")
        self.event(days=-5)
        self.event(status="completed")
        self.event(status="cancelled")
        self.event(archived=True)
        result = self.overview()["events"]
        self.assertEqual(result["by_status"], {"planned": 9, "active": 2, "completed": 1, "cancelled": 1})
        self.assertEqual((result["operational_total"], result["upcoming"]), (12, 9))
        self.assertEqual([row["id"] for row in result["schedule"]], [future_active, *upcoming[::-1][:5]])
        self.assertNotIn(active, [row["id"] for row in result["schedule"]])

    def test_attendance_checks_and_denominator_use_operational_sessions(self):
        attendee, absent, cancelled = [self.participant() for _ in range(3)]
        complete = self.event(days=-2, status="completed")
        live = self.event(days=-1, status="active")
        future = self.event()
        future_complete = self.event(status="completed")
        no_checkins = self.event(days=-3, status="active")
        zero_percent = self.event(days=-4, status="completed")
        for event in (complete, live):
            self.registration(event, attendee, checked_in=True)
            self.registration(event, absent)
            self.registration(event, cancelled, "cancelled", checked_in=True)
        for event in (future, future_complete, no_checkins, zero_percent):
            self.registration(event, attendee)
        for event in (self.event(status="cancelled"), self.event(archived=True)):
            self.registration(event, attendee, checked_in=True)
        foreign = self.participant(self.other_organization)
        self.registration(complete, foreign, checked_in=True)
        self.assertEqual(self.overview()["participation"], {
            "participants": 3, "active_registrations": 8, "attended": 2,
            "attendance_eligible_registrations": 5, "attendance_percentage": 40.0,
        })

    def test_task_counts_overdue_scope_and_preview_limit(self):
        planned = self.event()
        completed = self.event(days=-2, status="completed")
        past_due = [self.task(planned, "todo", offset) for offset in range(-2, -9, -1)]
        in_progress = self.task(completed, "in_progress", -1)
        self.task(planned, "done", -1)
        self.task(planned, "in_progress", 1)
        self.task(planned, "todo")
        for excluded in (self.event(status="cancelled"), self.event(archived=True), self.event(organization=self.other_organization)):
            self.task(excluded, "todo", -50)
        result = self.overview()["tasks"]
        preview = result.pop("overdue_tasks")
        self.assertEqual(result, {
            "total": 11, "todo": 8, "in_progress": 2, "done": 1, "overdue": 8,
            "completion_percentage": 9.1,
        })
        self.assertEqual([row["id"] for row in preview], past_due[::-1][:6])
        self.assertNotIn(in_progress, [row["id"] for row in preview])

    def test_inventory_decimal_boundaries_archive_and_warning_overlap(self):
        low = self.inventory_item("0.99", "1.00")
        out_low = self.inventory_item("0", "1")
        out_equal = self.inventory_item("0", "0")
        self.inventory_item("1.00", "1.00")
        self.inventory_item("1.01", "1.00")
        self.inventory_item("0", "1", archived=True)
        self.inventory_item("0", "1", organization=self.other_organization)
        result = self.overview()["inventory"]
        alerts = result.pop("alerts")
        self.assertEqual(result, {"active_items": 5, "low_stock": 2, "out_of_stock": 2, "warning_count": 3})
        self.assertEqual({row["id"] for row in alerts[:2]}, {out_low, out_equal})
        self.assertEqual(alerts[2]["id"], low)
        self.assertEqual(alerts[2]["current_quantity"], "0.99")
        for _ in range(6):
            self.inventory_item("0", "1")
        capped = self.overview()["inventory"]
        self.assertEqual((capped["warning_count"], len(capped["alerts"])), (9, 6))
        with self.engine.connect() as db:
            movements = db.scalar(text("""
                SELECT count(*) FROM inventory_movements m JOIN inventory_items i ON i.id = m.item_id
                WHERE i.organization_id = :org
            """), {"org": self.org["id"]})
        self.assertEqual(movements, 0)

    def test_authorization_isolation_validation_and_cache_control(self):
        foreign = self.event(organization=self.other_organization)
        result = self.overview()
        self.assertEqual(result["events"]["operational_total"], 0)
        self.assertNotIn(foreign, str(result))
        self.call(None, "GET", self.path, expected=401)
        outsider = self.accounts["outsider"]
        self.call(outsider, "GET", self.path, expected=404)
        self.call(self.owner, "GET", f"/api/v1/analytics/overview?organization_id={uuid4()}", expected=404)
        self.call(self.owner, "GET", "/api/v1/analytics/overview?organization_id=invalid", expected=422)
        member = self.add_member(self.owner, self.org, "Member")
        with self.engine.begin() as db:
            db.execute(text("UPDATE memberships SET status = 'inactive' WHERE organization_id = :org AND user_id = :user"),
                       dict(org=self.org["id"], user=member["id"]))
        self.call(member, "GET", self.path, expected=404)
        response = self.client.get(self.path, headers={"Authorization": f"Bearer {self.owner['token']}"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["cache-control"], "private, no-store")

    def test_general_endpoint_has_no_finance_and_existing_finance_roles_apply(self):
        budget = self.budget(self.owner, self.org, planned_amount="123456.78", name="Confidential fundraiser")
        self.event()
        finance = f"/api/v1/finance/summary?organization_id={self.org['id']}"
        for role in ("Owner", "Admin", "Treasurer", "Logistics", "Member", "Viewer"):
            with self.subTest(role=role):
                actor = self.owner if role == "Owner" else self.add_member(self.owner, self.org, role)
                overview = self.call(actor, "GET", self.path)
                self.assertEqual(set(overview), {"organization_id", "as_of", "events", "participation", "tasks", "inventory"})
                self.assertEqual(overview["events"]["upcoming"], 1)
                for confidential in (budget["id"], "123456.78", "Confidential fundraiser"):
                    self.assertNotIn(confidential, str(overview))
                if role in {"Owner", "Admin", "Treasurer"}:
                    result = self.call(actor, "GET", finance)
                    self.assertEqual(result[0]["planned_amount"], "123456.78")
                else:
                    self.call(actor, "GET", finance, expected=403)
