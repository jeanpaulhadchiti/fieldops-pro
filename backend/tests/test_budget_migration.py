"""Budget DDL and accounting safeguards only in fresh disposable PostgreSQL DBs."""
import os
import secrets
import unittest
import uuid
from datetime import date, datetime, timezone
from decimal import Decimal

from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import inspect, text
from sqlalchemy.exc import DBAPIError

from day9_server import validated_database_url
import test_inventory_order_migration as ordering


PARENT = "a91c4e7b2d60"
REVISION = "b12f01a7c902"
FINANCE_TABLES = {"finance_budgets", "finance_entries", "finance_audit", "finance_operations"}


class BudgetMigrationPreservation(unittest.TestCase):
    new_database = ordering.InventoryOrderMigration.new_database
    migrate = ordering.InventoryOrderMigration.migrate
    revision = ordering.InventoryOrderMigration.revision
    tables = ordering.InventoryOrderMigration.tables
    snapshot = ordering.InventoryOrderMigration.snapshot

    def setUp(self):
        self.source = validated_database_url(os.environ.get("FIELDOPS_TEST_DATABASE_URL"))
        if self.source.port == 5432:
            raise RuntimeError("Budget migration tests refuse the development PostgreSQL port")
        os.environ.setdefault("POSTGRES_PASSWORD", secrets.token_urlsafe(24))
        self.new_database()

    def historical_records(self):
        self.migrate("upgrade", PARENT)
        tables = self.tables()
        ids = {name: uuid.uuid4() for name in ("organization", "foreign_org", "user", "event", "foreign_event", "item", "movement")}
        with self.engine.begin() as connection:
            connection.execute(tables["users"].insert().values(id=ids["user"], name="Historical treasurer", email=f"preserved-{uuid.uuid4().hex}@example.com", password_hash="synthetic-placeholder"))
            for name in ("organization", "foreign_org"):
                connection.execute(tables["organizations"].insert().values(id=ids[name], name="Historical " + name))
            connection.execute(tables["memberships"].insert().values(id=uuid.uuid4(), organization_id=ids["organization"], user_id=ids["user"], role="Treasurer", status="active"))
            for event_name, org_name in (("event", "organization"), ("foreign_event", "foreign_org")):
                connection.execute(tables["events"].insert().values(id=ids[event_name], organization_id=ids[org_name], title="Preserve event", start_at=datetime(2026, 11, 11, 9, tzinfo=timezone.utc), end_at=datetime(2026, 11, 11, 18, tzinfo=timezone.utc)))
            connection.execute(tables["inventory_items"].insert().values(id=ids["item"], organization_id=ids["organization"], name="Preserve inventory", current_quantity=Decimal("1.25")))
            connection.execute(tables["inventory_movements"].insert().values(id=ids["movement"], organization_id=ids["organization"], item_id=ids["item"], sequence_number=1, movement_type="opening", quantity_before=Decimal("0"), quantity_delta=Decimal("1.25"), quantity_after=Decimal("1.25"), actor_id=ids["user"], notes="Historical audit retained"))
        return tables, ids

    def financial_records(self):
        old_tables, ids = self.historical_records()
        self.migrate("upgrade", REVISION)
        tables = self.tables()
        ids.update({name: uuid.uuid4() for name in ("budget", "general_budget", "entry", "audit", "operation")})
        with self.engine.begin() as connection:
            for key, event_id in (("budget", ids["event"]), ("general_budget", None)):
                connection.execute(tables["finance_budgets"].insert().values(id=ids[key], organization_id=ids["organization"], event_id=event_id, name="Financial fixture", currency="USD", planned_amount=Decimal("100.25"), created_by=ids["user"]))
            connection.execute(tables["finance_entries"].insert().values(id=ids["entry"], organization_id=ids["organization"], budget_id=ids["budget"], event_id=ids["event"], currency="USD", kind="expense", category="Travel", description="Fixture expense", amount=Decimal("10.25"), occurred_on=date(2026, 11, 11), created_by=ids["user"]))
            connection.execute(tables["finance_audit"].insert().values(id=ids["audit"], organization_id=ids["organization"], budget_id=ids["budget"], entry_id=ids["entry"], actor_id=ids["user"], action="entry.create", reason="Fixture creation", before=None, after={"amount": "10.25"}))
            connection.execute(tables["finance_operations"].insert().values(id=ids["operation"], organization_id=ids["organization"], operation_id=uuid.uuid4(), actor_id=ids["user"], request_hash="a" * 64, result={"amount": "10.25"}))
        return old_tables, tables, ids

    def test_upgrade_preserves_historical_data_and_empty_downgrade_roundtrip(self):
        old_tables, _ = self.historical_records()
        before = self.snapshot(old_tables)
        self.migrate("upgrade", REVISION)
        self.assertEqual(self.revision(), REVISION)
        self.assertTrue(FINANCE_TABLES.issubset(inspect(self.engine).get_table_names()))
        self.assertEqual(self.snapshot(old_tables), before)
        for table, column in (("finance_budgets", "planned_amount"), ("finance_entries", "amount")):
            definition = next(c for c in inspect(self.engine).get_columns(table) if c["name"] == column)
            self.assertEqual((definition["type"].precision, definition["type"].scale), (14, 2))
            self.assertFalse(definition["nullable"])
        self.migrate("downgrade", PARENT)
        self.assertEqual(self.revision(), PARENT)
        self.assertTrue(FINANCE_TABLES.isdisjoint(inspect(self.engine).get_table_names()))
        self.assertEqual(self.snapshot(old_tables), before)
        self.migrate("upgrade", REVISION)
        self.assertEqual(self.snapshot(old_tables), before)

    def test_financial_constraints_reject_invalid_amounts_currency_kind_and_scope(self):
        old_tables, tables, ids = self.financial_records()
        before = self.snapshot(old_tables)
        cases = [
            ("finance_budgets", ids["budget"], {"planned_amount": "NaN"}),
            ("finance_budgets", ids["budget"], {"planned_amount": "Infinity"}),
            ("finance_budgets", ids["budget"], {"planned_amount": "-0.01"}),
            ("finance_budgets", ids["budget"], {"planned_amount": "1000000000000"}),
            ("finance_budgets", ids["budget"], {"currency": "JPY"}),
            ("finance_budgets", ids["budget"], {"version": 0}),
            ("finance_budgets", ids["budget"], {"event_id": ids["foreign_event"]}),
            ("finance_entries", ids["entry"], {"amount": "NaN"}),
            ("finance_entries", ids["entry"], {"amount": "Infinity"}),
            ("finance_entries", ids["entry"], {"amount": "-Infinity"}),
            ("finance_entries", ids["entry"], {"amount": "0"}),
            ("finance_entries", ids["entry"], {"amount": "-0.01"}),
            ("finance_entries", ids["entry"], {"amount": "1000000000000"}),
            ("finance_entries", ids["entry"], {"kind": "refund"}),
            ("finance_entries", ids["entry"], {"status": "deleted"}),
            ("finance_entries", ids["entry"], {"currency": "EUR"}),
            ("finance_entries", ids["entry"], {"event_id": None}),
            ("finance_entries", ids["entry"], {"event_id": ids["foreign_event"]}),
            ("finance_entries", ids["entry"], {"organization_id": ids["foreign_org"]}),
        ]
        financial_before = self.snapshot({k: tables[k] for k in FINANCE_TABLES})
        for table, row_id, changes in cases:
            with self.subTest(table=table, changes=changes):
                with self.assertRaises(DBAPIError):
                    with self.engine.begin() as connection:
                        # Advance the valid version so amount/status constraints
                        # are actually reached, rather than all failing early
                        # at the optimistic-version trigger.
                        connection.execute(tables[table].update().where(tables[table].c.id == row_id).values(**{"version": 2, **changes}))
        self.assertEqual(self.snapshot(old_tables), before)
        self.assertEqual(self.snapshot({k: tables[k] for k in FINANCE_TABLES}), financial_before)
        # INSERT has no old-version/identity check and independently exercises
        # the amount/kind/status/currency and tenant inheritance protections.
        budget_values = dict(organization_id=ids["organization"], event_id=ids["event"], name="Constraint check", currency="USD", planned_amount=Decimal("1.00"), created_by=ids["user"])
        entry_values = dict(organization_id=ids["organization"], budget_id=ids["budget"], event_id=ids["event"], currency="USD", kind="expense", category="Travel", description="Constraint check", amount=Decimal("1.00"), occurred_on=date(2026, 11, 11), created_by=ids["user"])
        inserts = [
            ("finance_budgets", budget_values, {"event_id": ids["foreign_event"]}),
            ("finance_budgets", budget_values, {"currency": "JPY"}),
            ("finance_budgets", budget_values, {"planned_amount": "NaN"}),
            ("finance_budgets", budget_values, {"planned_amount": "-0.01"}),
            ("finance_entries", entry_values, {"amount": "NaN"}),
            ("finance_entries", entry_values, {"amount": "0"}),
            ("finance_entries", entry_values, {"kind": "refund"}),
            ("finance_entries", entry_values, {"status": "deleted"}),
            ("finance_entries", entry_values, {"currency": "EUR"}),
            ("finance_entries", entry_values, {"organization_id": ids["foreign_org"]}),
            ("finance_entries", entry_values, {"event_id": None}),
            ("finance_entries", entry_values, {"event_id": ids["foreign_event"]}),
        ]
        for table, values, changes in inserts:
            with self.subTest(insert_table=table, changes=changes):
                with self.assertRaises(DBAPIError):
                    with self.engine.begin() as connection:
                        connection.execute(tables[table].insert().values(id=uuid.uuid4(), **{**values, **changes}))
        self.assertEqual(self.snapshot({k: tables[k] for k in FINANCE_TABLES}), financial_before)
        # Positive controls show valid corrections are accepted with a new
        # version and retain exact NUMERIC precision.
        with self.engine.begin() as connection:
            connection.execute(tables["finance_budgets"].update().where(tables["finance_budgets"].c.id == ids["budget"]).values(planned_amount=Decimal("100.35"), version=2))
            connection.execute(tables["finance_entries"].update().where(tables["finance_entries"].c.id == ids["entry"]).values(amount=Decimal("10.35"), version=2))
            self.assertEqual(connection.scalar(text("SELECT planned_amount FROM finance_budgets WHERE id=:id"), {"id": ids["budget"]}), Decimal("100.35"))
            self.assertEqual(connection.scalar(text("SELECT amount FROM finance_entries WHERE id=:id"), {"id": ids["entry"]}), Decimal("10.35"))

    def test_audit_and_receipts_cannot_be_changed_deleted_or_truncated(self):
        _, tables, ids = self.financial_records()
        before = self.snapshot({k: tables[k] for k in FINANCE_TABLES})
        for table, key, changes in (("finance_audit", "audit", {"reason": "Tampered"}), ("finance_operations", "operation", {"result": {"amount": "999"}})):
            for action in ("update", "delete", "truncate"):
                with self.subTest(table=table, action=action):
                    with self.assertRaises(DBAPIError):
                        with self.engine.begin() as connection:
                            if action == "update":
                                connection.execute(tables[table].update().where(tables[table].c.id == ids[key]).values(**changes))
                            elif action == "delete":
                                connection.execute(tables[table].delete().where(tables[table].c.id == ids[key]))
                            else:
                                connection.execute(text(f"TRUNCATE TABLE {table}"))
        self.assertEqual(self.snapshot({k: tables[k] for k in FINANCE_TABLES}), before)

    def test_accounting_records_cannot_be_deleted_and_populated_downgrade_refuses(self):
        old_tables, tables, ids = self.financial_records()
        before = self.snapshot(tables)
        for table, key in (("finance_entries", "entry"), ("finance_budgets", "general_budget")):
            with self.subTest(table=table):
                with self.assertRaises(DBAPIError):
                    with self.engine.begin() as connection:
                        connection.execute(tables[table].delete().where(tables[table].c.id == ids[key]))
        # A routine migration rollback must not erase persisted accounting history.
        with self.assertRaises(Exception):
            self.migrate("downgrade", PARENT)
        self.assertEqual(self.revision(), REVISION)
        self.assertEqual(self.snapshot(tables), before)
        self.assertEqual(self.snapshot(old_tables), {k: before[k] for k in old_tables})

    def test_head_schema_matches_registered_sqlalchemy_models(self):
        from app.models.base import Base
        import app.models  # noqa: F401 - registers every model

        self.migrate("upgrade", "head")
        with self.engine.connect() as connection:
            differences = compare_metadata(MigrationContext.configure(connection), Base.metadata)
        self.assertEqual(differences, [])


if __name__ == "__main__":
    unittest.main(verbosity=2)
