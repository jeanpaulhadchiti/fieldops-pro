"""Budget and financial record API. No destructive financial deletion routes."""

import uuid
from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models.finance import Budget, FinancialEntry, FinanceAudit
from app.models.user import User
from app.schemas.finance import (
    AuditRead, BudgetCreate, BudgetRead, BudgetUpdate, CurrencySummary,
    EntryCreate, EntryRead, EntryUpdate, Revision,
)
from app.services import finance


router = APIRouter(prefix="/api/v1/finance", tags=["Budget Management"])


@router.get("/summary", response_model=list[CurrencySummary])
def get_summary(organization_id: uuid.UUID, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    finance.require_access(db, organization_id, user.id)
    return finance.summary(db, organization_id)


@router.get("/budgets", response_model=list[BudgetRead])
def list_budgets(
    organization_id: uuid.UUID, archived: bool | None = None,
    event_id: uuid.UUID | None = None, search: str | None = Query(default=None, max_length=150),
    limit: int = Query(default=100, ge=1, le=100), offset: int = Query(default=0, ge=0),
    user: User = Depends(get_current_user), db: Session = Depends(get_db),
):
    finance.require_access(db, organization_id, user.id)
    query = finance.budget_query(organization_id)
    if archived is not None:
        query = query.where(Budget.archived == archived)
    if event_id is not None:
        query = query.where(Budget.event_id == event_id)
    if search and search.strip():
        query = query.where(Budget.name.icontains(search.strip(), autoescape=True))
    return [finance.budget_result(row) for row in db.execute(
        query.order_by(Budget.created_at.desc(), Budget.id).offset(offset).limit(limit),
    ).all()]


@router.post("/budgets", response_model=BudgetRead, status_code=201)
def post_budget(data: BudgetCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return finance.create_budget(db, user, data)


@router.get("/budgets/{budget_id}", response_model=BudgetRead)
def get_budget(budget_id: uuid.UUID, organization_id: uuid.UUID,
               user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    finance.require_access(db, organization_id, user.id)
    return finance.read_budget(db, organization_id, budget_id)


@router.patch("/budgets/{budget_id}", response_model=BudgetRead)
def patch_budget(budget_id: uuid.UUID, organization_id: uuid.UUID, data: BudgetUpdate,
                 user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return finance.change_budget(db, user, organization_id, budget_id, data)


@router.post("/budgets/{budget_id}/archive", response_model=BudgetRead)
def archive_budget(budget_id: uuid.UUID, organization_id: uuid.UUID, data: Revision,
                   user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return finance.change_budget(db, user, organization_id, budget_id, data, "archive")


@router.post("/budgets/{budget_id}/restore", response_model=BudgetRead)
def restore_budget(budget_id: uuid.UUID, organization_id: uuid.UUID, data: Revision,
                   user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return finance.change_budget(db, user, organization_id, budget_id, data, "restore")


@router.get("/budgets/{budget_id}/history", response_model=list[AuditRead])
def get_history(
    budget_id: uuid.UUID, organization_id: uuid.UUID,
    limit: int = Query(default=100, ge=1, le=100), offset: int = Query(default=0, ge=0),
    user: User = Depends(get_current_user), db: Session = Depends(get_db),
):
    finance.require_access(db, organization_id, user.id)
    finance.get_budget(db, organization_id, budget_id)
    return db.scalars(select(FinanceAudit).where(
        FinanceAudit.organization_id == organization_id, FinanceAudit.budget_id == budget_id,
    ).order_by(FinanceAudit.sequence_number.desc()).offset(offset).limit(limit)).all()


@router.get("/entries", response_model=list[EntryRead])
def list_entries(
    organization_id: uuid.UUID, budget_id: uuid.UUID | None = None, event_id: uuid.UUID | None = None,
    kind: Literal["income", "expense"] | None = None, status_filter: Literal["posted", "void"] | None = None,
    search: str | None = Query(default=None, max_length=150),
    limit: int = Query(default=100, ge=1, le=100), offset: int = Query(default=0, ge=0),
    user: User = Depends(get_current_user), db: Session = Depends(get_db),
):
    finance.require_access(db, organization_id, user.id)
    query = select(FinancialEntry).where(FinancialEntry.organization_id == organization_id)
    for column, value in ((FinancialEntry.budget_id, budget_id), (FinancialEntry.event_id, event_id),
                          (FinancialEntry.kind, kind), (FinancialEntry.status, status_filter)):
        if value is not None:
            query = query.where(column == value)
    if search and search.strip():
        query = query.where(or_(
            FinancialEntry.description.icontains(search.strip(), autoescape=True),
            FinancialEntry.category.icontains(search.strip(), autoescape=True),
        ))
    return [finance.snapshot(entry) for entry in db.scalars(query.order_by(
        FinancialEntry.occurred_on.desc(), FinancialEntry.created_at.desc(), FinancialEntry.id,
    ).offset(offset).limit(limit)).all()]


@router.post("/entries", response_model=EntryRead, status_code=201)
def post_entry(data: EntryCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return finance.create_entry(db, user, data)


@router.get("/entries/{entry_id}", response_model=EntryRead)
def get_entry(entry_id: uuid.UUID, organization_id: uuid.UUID,
              user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    finance.require_access(db, organization_id, user.id)
    return finance.snapshot(finance.get_entry(db, organization_id, entry_id))


@router.patch("/entries/{entry_id}", response_model=EntryRead)
def patch_entry(entry_id: uuid.UUID, organization_id: uuid.UUID, data: EntryUpdate,
                user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return finance.change_entry(db, user, organization_id, entry_id, data)


@router.post("/entries/{entry_id}/void", response_model=EntryRead)
def void_entry(entry_id: uuid.UUID, organization_id: uuid.UUID, data: Revision,
               user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return finance.change_entry(db, user, organization_id, entry_id, data, "void")
