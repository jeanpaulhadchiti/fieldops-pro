"""Financial envelopes, their records, and durable append-only audit receipts."""

import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    BigInteger, Boolean, CheckConstraint, Date, DateTime, ForeignKey,
    ForeignKeyConstraint, Identity, Index, Integer, Numeric, String,
    UniqueConstraint, func,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class Budget(Base):
    __tablename__ = "finance_budgets"
    __table_args__ = (
        UniqueConstraint("organization_id", "id", name="uq_finance_budget_scope"),
        ForeignKeyConstraint(
            ["organization_id", "event_id"], ["events.organization_id", "events.id"],
            name="fk_finance_budget_event_scope",
        ),
        CheckConstraint("currency IN ('USD','EUR','GBP','LBP')", name="ck_finance_budget_currency"),
        CheckConstraint("planned_amount >= 0 AND planned_amount <= 999999999999.99", name="ck_finance_budget_amount"),
        CheckConstraint("version > 0", name="ck_finance_budget_version"),
        CheckConstraint("length(trim(name)) > 0", name="ck_finance_budget_name"),
        Index("ix_finance_budgets_scope", "organization_id", "created_at", "id"),
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    organization_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("organizations.id"), nullable=False)
    event_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    planned_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    archived: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    created_by: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class FinancialEntry(Base):
    __tablename__ = "finance_entries"
    __table_args__ = (
        ForeignKeyConstraint(
            ["organization_id", "budget_id"], ["finance_budgets.organization_id", "finance_budgets.id"],
            name="fk_finance_entry_budget_scope",
        ),
        UniqueConstraint("organization_id", "budget_id", "id", name="uq_finance_entry_scope"),
        CheckConstraint("kind IN ('income','expense')", name="ck_finance_entry_kind"),
        CheckConstraint("status IN ('posted','void')", name="ck_finance_entry_status"),
        CheckConstraint("amount > 0 AND amount <= 999999999999.99", name="ck_finance_entry_amount"),
        CheckConstraint("currency IN ('USD','EUR','GBP','LBP')", name="ck_finance_entry_currency"),
        CheckConstraint("version > 0", name="ck_finance_entry_version"),
        CheckConstraint("length(trim(description)) > 0 AND length(trim(category)) > 0", name="ck_finance_entry_text"),
        Index("ix_finance_entries_scope", "organization_id", "budget_id", "occurred_on", "id"),
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    organization_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("organizations.id"), nullable=False)
    budget_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    event_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("events.id"), nullable=True)
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    kind: Mapped[str] = mapped_column(String(10), nullable=False)
    category: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[str] = mapped_column(String(1000), nullable=False)
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    occurred_on: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[str] = mapped_column(String(10), nullable=False, default="posted", server_default="posted")
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    created_by: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class FinanceAudit(Base):
    __tablename__ = "finance_audit"
    __table_args__ = (
        ForeignKeyConstraint(
            ["organization_id", "budget_id"], ["finance_budgets.organization_id", "finance_budgets.id"],
            name="fk_finance_audit_budget_scope",
        ),
        ForeignKeyConstraint(
            ["organization_id", "budget_id", "entry_id"],
            ["finance_entries.organization_id", "finance_entries.budget_id", "finance_entries.id"],
            name="fk_finance_audit_entry_scope",
        ),
        Index("ix_finance_audit_scope", "organization_id", "budget_id", "sequence_number"),
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    sequence_number: Mapped[int] = mapped_column(BigInteger, Identity(), unique=True, nullable=False)
    organization_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("organizations.id"), nullable=False)
    budget_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    entry_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    actor_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    action: Mapped[str] = mapped_column(String(30), nullable=False)
    reason: Mapped[str] = mapped_column(String(500), nullable=False)
    before: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    after: Mapped[dict] = mapped_column(JSONB, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class FinanceOperation(Base):
    __tablename__ = "finance_operations"
    __table_args__ = (UniqueConstraint("organization_id", "operation_id", name="uq_finance_operation"),)
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    organization_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("organizations.id"), nullable=False)
    operation_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    actor_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    request_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    result: Mapped[dict] = mapped_column(JSONB, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
