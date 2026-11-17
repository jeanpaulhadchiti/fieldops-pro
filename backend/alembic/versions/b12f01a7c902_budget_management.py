"""Add financial budgets, records, immutable audit history and replay receipts.

Revision ID: b12f01a7c902
Revises: a91c4e7b2d60

No existing financial or application data is modified. A downgrade is permitted
only while all new financial tables are empty, to avoid destroying accounting
history. The operator must use an explicitly reviewed retention/export process
if a populated installation ever needs to retire this module.
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "b12f01a7c902"
down_revision = "a91c4e7b2d60"
branch_labels = None
depends_on = None


def identity():
    return sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True)


def organization():
    return sa.Column("organization_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("organizations.id"), nullable=False)


def created_at():
    return sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)


def upgrade():
    op.create_unique_constraint("uq_events_organization_id", "events", ["organization_id", "id"])
    op.create_table(
        "finance_budgets", identity(), organization(),
        sa.Column("event_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("name", sa.String(150), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False),
        sa.Column("planned_amount", sa.Numeric(14, 2), nullable=False),
        sa.Column("archived", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("version", sa.Integer(), server_default="1", nullable=False),
        sa.Column("created_by", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=False),
        created_at(),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("organization_id", "id", name="uq_finance_budget_scope"),
        sa.ForeignKeyConstraint(["organization_id", "event_id"], ["events.organization_id", "events.id"], name="fk_finance_budget_event_scope"),
        sa.CheckConstraint("currency IN ('USD','EUR','GBP','LBP')", name="ck_finance_budget_currency"),
        sa.CheckConstraint("planned_amount >= 0 AND planned_amount <= 999999999999.99", name="ck_finance_budget_amount"),
        sa.CheckConstraint("version > 0", name="ck_finance_budget_version"),
        sa.CheckConstraint("length(trim(name)) > 0", name="ck_finance_budget_name"),
    )
    op.create_index("ix_finance_budgets_scope", "finance_budgets", ["organization_id", "created_at", "id"])
    op.create_table(
        "finance_entries", identity(), organization(),
        sa.Column("budget_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("event_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("events.id"), nullable=True),
        sa.Column("currency", sa.String(3), nullable=False),
        sa.Column("kind", sa.String(10), nullable=False),
        sa.Column("category", sa.String(100), nullable=False),
        sa.Column("description", sa.String(1000), nullable=False),
        sa.Column("amount", sa.Numeric(14, 2), nullable=False),
        sa.Column("occurred_on", sa.Date(), nullable=False),
        sa.Column("status", sa.String(10), server_default="posted", nullable=False),
        sa.Column("version", sa.Integer(), server_default="1", nullable=False),
        sa.Column("created_by", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=False),
        created_at(),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["organization_id", "budget_id"], ["finance_budgets.organization_id", "finance_budgets.id"], name="fk_finance_entry_budget_scope"),
        sa.UniqueConstraint("organization_id", "budget_id", "id", name="uq_finance_entry_scope"),
        sa.CheckConstraint("kind IN ('income','expense')", name="ck_finance_entry_kind"),
        sa.CheckConstraint("status IN ('posted','void')", name="ck_finance_entry_status"),
        sa.CheckConstraint("amount > 0 AND amount <= 999999999999.99", name="ck_finance_entry_amount"),
        sa.CheckConstraint("currency IN ('USD','EUR','GBP','LBP')", name="ck_finance_entry_currency"),
        sa.CheckConstraint("version > 0", name="ck_finance_entry_version"),
        sa.CheckConstraint("length(trim(description)) > 0 AND length(trim(category)) > 0", name="ck_finance_entry_text"),
    )
    op.create_index("ix_finance_entries_scope", "finance_entries", ["organization_id", "budget_id", "occurred_on", "id"])
    op.create_table(
        "finance_audit", identity(),
        sa.Column("sequence_number", sa.BigInteger(), sa.Identity(), unique=True, nullable=False),
        organization(), sa.Column("budget_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("entry_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("actor_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("action", sa.String(30), nullable=False),
        sa.Column("reason", sa.String(500), nullable=False),
        sa.Column("before", postgresql.JSONB(), nullable=True),
        sa.Column("after", postgresql.JSONB(), nullable=False), created_at(),
        sa.ForeignKeyConstraint(["organization_id", "budget_id"], ["finance_budgets.organization_id", "finance_budgets.id"], name="fk_finance_audit_budget_scope"),
        sa.ForeignKeyConstraint(["organization_id", "budget_id", "entry_id"], ["finance_entries.organization_id", "finance_entries.budget_id", "finance_entries.id"], name="fk_finance_audit_entry_scope"),
    )
    op.create_index("ix_finance_audit_scope", "finance_audit", ["organization_id", "budget_id", "sequence_number"])
    op.create_table(
        "finance_operations", identity(), organization(),
        sa.Column("operation_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("actor_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("request_hash", sa.String(64), nullable=False),
        sa.Column("result", postgresql.JSONB(), nullable=False), created_at(),
        sa.UniqueConstraint("organization_id", "operation_id", name="uq_finance_operation"),
    )
    op.execute("""
        CREATE FUNCTION finance_reject_history_change() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          RAISE EXCEPTION 'Financial history cannot be deleted or rewritten' USING ERRCODE = '23514';
        END $$
    """)
    for table in ("finance_budgets", "finance_entries", "finance_audit", "finance_operations"):
        operations = "UPDATE OR DELETE" if table in ("finance_audit", "finance_operations") else "DELETE"
        op.execute(f"CREATE TRIGGER {table}_retain BEFORE {operations} ON {table} FOR EACH ROW EXECUTE FUNCTION finance_reject_history_change()")
        op.execute(f"CREATE TRIGGER {table}_retain_all BEFORE TRUNCATE ON {table} FOR EACH STATEMENT EXECUTE FUNCTION finance_reject_history_change()")
    op.execute("""
        CREATE FUNCTION finance_validate_budget_change() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF ROW(NEW.id, NEW.organization_id, NEW.event_id, NEW.currency, NEW.created_by, NEW.created_at)
             IS DISTINCT FROM ROW(OLD.id, OLD.organization_id, OLD.event_id, OLD.currency, OLD.created_by, OLD.created_at)
             OR NEW.version <> OLD.version + 1 THEN
            RAISE EXCEPTION 'Budget identity and currency are immutable; version must advance' USING ERRCODE = '23514';
          END IF;
          RETURN NEW;
        END $$
    """)
    op.execute("CREATE TRIGGER finance_budgets_identity BEFORE UPDATE ON finance_budgets FOR EACH ROW EXECUTE FUNCTION finance_validate_budget_change()")
    op.execute("""
        CREATE FUNCTION finance_validate_entry_change() RETURNS trigger LANGUAGE plpgsql AS $$
        DECLARE target finance_budgets%ROWTYPE;
        BEGIN
          IF TG_OP = 'UPDATE' THEN
            IF OLD.status = 'void'
               OR ROW(NEW.id, NEW.organization_id, NEW.budget_id, NEW.event_id, NEW.currency, NEW.kind, NEW.created_by, NEW.created_at)
                  IS DISTINCT FROM ROW(OLD.id, OLD.organization_id, OLD.budget_id, OLD.event_id, OLD.currency, OLD.kind, OLD.created_by, OLD.created_at)
               OR NEW.version <> OLD.version + 1 THEN
              RAISE EXCEPTION 'Financial record identity is immutable; void records are final; version must advance' USING ERRCODE = '23514';
            END IF;
          END IF;
          SELECT * INTO target FROM finance_budgets WHERE id = NEW.budget_id AND organization_id = NEW.organization_id;
          IF NOT FOUND OR NEW.currency IS DISTINCT FROM target.currency OR NEW.event_id IS DISTINCT FROM target.event_id THEN
            RAISE EXCEPTION 'Financial record must inherit its budget organization, event and currency' USING ERRCODE = '23514';
          END IF;
          RETURN NEW;
        END $$
    """)
    op.execute("CREATE TRIGGER finance_entries_identity BEFORE INSERT OR UPDATE ON finance_entries FOR EACH ROW EXECUTE FUNCTION finance_validate_entry_change()")


def downgrade():
    connection = op.get_bind()
    tables = ("finance_audit", "finance_operations", "finance_entries", "finance_budgets")
    # The exclusive lock closes the check/drop race with a financial writer.
    connection.execute(sa.text("LOCK TABLE finance_budgets, finance_entries, finance_audit, finance_operations IN ACCESS EXCLUSIVE MODE NOWAIT"))
    if any(connection.scalar(sa.text(f"SELECT EXISTS (SELECT 1 FROM {table})")) for table in tables):
        raise RuntimeError("Budget downgrade refused: accounting history exists and must be preserved")
    for table in tables:
        op.drop_table(table)
    op.execute("DROP FUNCTION finance_validate_entry_change()")
    op.execute("DROP FUNCTION finance_validate_budget_change()")
    op.execute("DROP FUNCTION finance_reject_history_change()")
    op.drop_constraint("uq_events_organization_id", "events", type_="unique")
