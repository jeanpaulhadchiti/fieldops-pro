"""Tenant-scoped financial transactions with durable replay and audit history.

Budgets are disjoint spending envelopes. Income is cash activity, not an
automatic increase in an approved budget. No currency conversion is performed.
"""

import hashlib
import json
from datetime import datetime, timezone
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import case, func, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from app.models.event import Event
from app.models.finance import Budget, FinancialEntry, FinanceAudit, FinanceOperation
from app.models.membership import Membership
from app.models.organization import Organization


READ_ROLES = {"Owner", "Treasurer", "Admin"}
WRITE_ROLES = {"Owner", "Treasurer"}
ZERO = Decimal("0")


def require_access(db, organization_id, user_id, write=False):
    def membership():
        record = db.scalar(select(Membership).where(
            Membership.organization_id == organization_id,
            Membership.user_id == user_id,
            Membership.status == "active",
        ).execution_options(populate_existing=True))
        if record is None:
            raise HTTPException(404, "Organization not found")
        if record.role not in (WRITE_ROLES if write else READ_ROLES):
            raise HTTPException(403, "Financial permission denied")
    membership()
    if write:
        # Match the organization's archive/member/event lock order. Revalidate
        # access after waiting so a revoked role cannot complete a queued write.
        organization = db.scalar(select(Organization).where(
            Organization.id == organization_id,
        ).with_for_update().execution_options(populate_existing=True))
        membership()
        if organization is None:
            raise HTTPException(404, "Organization not found")
        if organization.archived_at is not None:
            raise HTTPException(409, "This organization is archived. Restore it before making financial changes.")


def fixed(value):
    return format(value if value is not None else ZERO, ".2f")


def snapshot(record):
    result = {}
    for column in record.__table__.columns:
        value = getattr(record, column.name)
        if isinstance(value, Decimal):
            value = fixed(value)
        elif hasattr(value, "isoformat"):
            value = value.isoformat()
        elif value is not None and not isinstance(value, (str, bool, int)):
            value = str(value)
        result[column.name] = value
    return result


def totals_query(organization_id):
    return select(
        FinancialEntry.budget_id,
        func.sum(case((FinancialEntry.kind == "expense", FinancialEntry.amount), else_=ZERO)).label("spent"),
        func.sum(case((FinancialEntry.kind == "income", FinancialEntry.amount), else_=ZERO)).label("income"),
    ).where(
        FinancialEntry.organization_id == organization_id,
        FinancialEntry.status == "posted",
    ).group_by(FinancialEntry.budget_id).subquery()


def budget_query(organization_id):
    totals = totals_query(organization_id)
    return select(Budget, totals.c.spent, totals.c.income).outerjoin(
        totals, totals.c.budget_id == Budget.id,
    ).where(Budget.organization_id == organization_id)


def budget_result(row):
    budget, spent, income = row
    spent, income = spent or ZERO, income or ZERO
    return {**snapshot(budget), "spent": fixed(spent), "income": fixed(income),
            "remaining": fixed(budget.planned_amount - spent), "net": fixed(income - spent)}


def read_budget(db, organization_id, budget_id):
    row = db.execute(budget_query(organization_id).where(Budget.id == budget_id)).first()
    if row is None:
        raise HTTPException(404, "Budget not found")
    return budget_result(row)


def get_budget(db, organization_id, budget_id):
    budget = db.scalar(select(Budget).where(
        Budget.id == budget_id, Budget.organization_id == organization_id,
    ))
    if budget is None:
        raise HTTPException(404, "Budget not found")
    return budget


def get_entry(db, organization_id, entry_id):
    entry = db.scalar(select(FinancialEntry).where(
        FinancialEntry.id == entry_id, FinancialEntry.organization_id == organization_id,
    ))
    if entry is None:
        raise HTTPException(404, "Financial record not found")
    return entry


def validate_event(db, organization_id, event_id):
    if event_id is None:
        return
    event = db.scalar(select(Event).where(
        Event.id == event_id, Event.organization_id == organization_id,
    ).execution_options(populate_existing=True))
    if event is None:
        raise HTTPException(404, "Event not found in this organization")
    if event.archived_at is not None:
        raise HTTPException(409, "New budgets and financial records cannot be created for an archived event")


def editable_budget(db, organization_id, budget_id, new_record=False):
    budget = get_budget(db, organization_id, budget_id)
    if budget.archived:
        raise HTTPException(409, "Restore this budget before recording financial changes")
    # Archiving an event stops new allocations and records. Corrections/voids
    # remain possible because the event lifecycle has no restore operation.
    if new_record:
        validate_event(db, organization_id, budget.event_id)
    return budget


def check_version(record, expected):
    if record.version != expected:
        raise HTTPException(409, "This record has changed. Refresh it before submitting a new operation.")


def audit(db, user, budget_id, organization_id, action, reason, before, after, entry_id=None):
    db.add(FinanceAudit(
        organization_id=organization_id, budget_id=budget_id, entry_id=entry_id,
        actor_id=user.id, action=action, reason=reason, before=before, after=after,
    ))


def transact(db, user, organization_id, operation, route, perform):
    """One org lock, one successful operation receipt, one atomic commit."""
    try:
        require_access(db, organization_id, user.id, write=True)
        request_hash = hashlib.sha256(json.dumps({
            "route": route, "payload": operation.model_dump(mode="json"),
        }, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
        receipt = db.scalar(select(FinanceOperation).where(
            FinanceOperation.organization_id == organization_id,
            FinanceOperation.operation_id == operation.operation_id,
        ))
        if receipt is not None:
            if receipt.actor_id != user.id or receipt.request_hash != request_hash:
                raise HTTPException(409, "Operation ID has already been used for a different financial request")
            # The original committed response is returned, even if a subsequent
            # correction has changed the resource. No additional audit is added.
            return receipt.result
        result = perform()
        db.add(FinanceOperation(
            organization_id=organization_id, operation_id=operation.operation_id,
            actor_id=user.id, request_hash=request_hash, result=result,
        ))
        db.commit()
        return result
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Financial operation conflicts with stored records")
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(500, "Could not save the financial operation")


def create_budget(db, user, data):
    def perform():
        validate_event(db, data.organization_id, data.event_id)
        budget = Budget(**data.model_dump(exclude={"operation_id"}), created_by=user.id)
        db.add(budget)
        db.flush()
        result = read_budget(db, data.organization_id, budget.id)
        audit(db, user, budget.id, data.organization_id, "budget_create", "Budget created", None, result)
        return result
    return transact(db, user, data.organization_id, data, "POST/budgets", perform)


def change_budget(db, user, organization_id, budget_id, data, action="update"):
    def perform():
        budget = get_budget(db, organization_id, budget_id)
        check_version(budget, data.expected_version)
        before = read_budget(db, organization_id, budget_id)
        if action == "update":
            if budget.archived:
                raise HTTPException(409, "Restore this budget before editing it")
            fields = data.model_dump(exclude_unset=True, exclude={"operation_id", "expected_version", "reason"})
            if not fields:
                raise HTTPException(422, "Provide a budget field to update")
            for name, value in fields.items():
                setattr(budget, name, value)
        else:
            archived = action == "archive"
            if budget.archived == archived:
                raise HTTPException(409, "Budget is already in the requested archive state")
            budget.archived = archived
        budget.version += 1
        budget.updated_at = datetime.now(timezone.utc)
        db.flush()
        result = read_budget(db, organization_id, budget_id)
        audit(db, user, budget.id, organization_id, f"budget_{action}", data.reason, before, result)
        return result
    return transact(db, user, organization_id, data, f"{action}/budgets/{budget_id}", perform)


def create_entry(db, user, data):
    def perform():
        budget = editable_budget(db, data.organization_id, data.budget_id, new_record=True)
        entry = FinancialEntry(
            **data.model_dump(exclude={"operation_id"}), created_by=user.id,
            event_id=budget.event_id, currency=budget.currency,
        )
        db.add(entry)
        db.flush()
        result = snapshot(entry)
        audit(db, user, budget.id, data.organization_id, "entry_create", "Financial record created", None, result, entry.id)
        return result
    return transact(db, user, data.organization_id, data, "POST/entries", perform)


def change_entry(db, user, organization_id, entry_id, data, action="update"):
    def perform():
        entry = get_entry(db, organization_id, entry_id)
        editable_budget(db, organization_id, entry.budget_id)
        check_version(entry, data.expected_version)
        if entry.status == "void":
            raise HTTPException(409, "Voided financial records cannot be changed")
        before = snapshot(entry)
        if action == "void":
            entry.status = "void"
        else:
            fields = data.model_dump(exclude_unset=True, exclude={"operation_id", "expected_version", "reason"})
            if not fields:
                raise HTTPException(422, "Provide a financial record field to update")
            for name, value in fields.items():
                setattr(entry, name, value)
        entry.version += 1
        entry.updated_at = datetime.now(timezone.utc)
        db.flush()
        result = snapshot(entry)
        audit(db, user, entry.budget_id, organization_id, f"entry_{action}", data.reason, before, result, entry.id)
        return result
    return transact(db, user, organization_id, data, f"{action}/entries/{entry_id}", perform)


def summary(db, organization_id):
    totals = totals_query(organization_id)
    rows = db.execute(select(
        Budget.currency, func.sum(Budget.planned_amount),
        func.sum(func.coalesce(totals.c.spent, ZERO)),
        func.sum(func.coalesce(totals.c.income, ZERO)),
    ).outerjoin(totals, totals.c.budget_id == Budget.id).where(
        Budget.organization_id == organization_id,
    ).group_by(Budget.currency).order_by(Budget.currency)).all()
    return [{"currency": currency, "planned_amount": fixed(planned), "spent": fixed(spent),
             "income": fixed(income), "remaining": fixed(planned - spent), "net": fixed(income - spent)}
            for currency, planned, spent, income in rows]
