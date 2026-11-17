"""Money enters as decimal strings and leaves as fixed-point decimal strings."""

import re
import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, field_validator


def money_string(value):
    if not isinstance(value, str) or not re.fullmatch(r"(?:0|[1-9][0-9]{0,11})(?:\.[0-9]{1,2})?", value):
        raise ValueError("Use a decimal string with at most 12 whole digits and 2 decimal places")
    return Decimal(value)


Money = Annotated[Decimal, BeforeValidator(money_string)]
Currency = Literal["USD", "EUR", "GBP", "LBP"]


def date_string(value):
    if not isinstance(value, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
        raise ValueError("Use a calendar date in YYYY-MM-DD format")
    return value


CalendarDate = Annotated[date, BeforeValidator(date_string)]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    @field_validator("*", mode="before")
    @classmethod
    def reject_nul(cls, value):
        if isinstance(value, str) and "\x00" in value:
            raise ValueError("Text cannot contain a null character")
        return value


class Operation(Input):
    operation_id: uuid.UUID


class Revision(Operation):
    expected_version: int = Field(ge=1, strict=True)
    reason: str = Field(min_length=1, max_length=500)


class BudgetCreate(Operation):
    organization_id: uuid.UUID
    event_id: uuid.UUID | None = None
    name: str = Field(min_length=1, max_length=150)
    currency: Currency
    planned_amount: Money = Field(ge=Decimal("0"), le=Decimal("999999999999.99"))


class BudgetUpdate(Revision):
    name: str | None = Field(default=None, min_length=1, max_length=150)
    planned_amount: Money | None = Field(default=None, ge=Decimal("0"), le=Decimal("999999999999.99"))

    @field_validator("name", "planned_amount", mode="before")
    @classmethod
    def no_null(cls, value):
        if value is None:
            raise ValueError("Field cannot be null")
        return value


class EntryCreate(Operation):
    organization_id: uuid.UUID
    budget_id: uuid.UUID
    kind: Literal["income", "expense"]
    category: str = Field(min_length=1, max_length=100)
    description: str = Field(min_length=1, max_length=1000)
    amount: Money = Field(gt=Decimal("0"), le=Decimal("999999999999.99"))
    occurred_on: CalendarDate


class EntryUpdate(Revision):
    category: str | None = Field(default=None, min_length=1, max_length=100)
    description: str | None = Field(default=None, min_length=1, max_length=1000)
    amount: Money | None = Field(default=None, gt=Decimal("0"), le=Decimal("999999999999.99"))
    occurred_on: CalendarDate | None = None

    @field_validator("category", "description", "amount", "occurred_on", mode="before")
    @classmethod
    def no_null(cls, value):
        if value is None:
            raise ValueError("Field cannot be null")
        return value


class BudgetRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    event_id: uuid.UUID | None
    name: str
    currency: Currency
    planned_amount: str
    archived: bool
    version: int
    created_by: uuid.UUID
    created_at: datetime
    updated_at: datetime
    spent: str
    income: str
    remaining: str
    net: str


class EntryRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    budget_id: uuid.UUID
    event_id: uuid.UUID | None
    currency: Currency
    kind: Literal["income", "expense"]
    category: str
    description: str
    amount: str
    occurred_on: date
    status: Literal["posted", "void"]
    version: int
    created_by: uuid.UUID
    created_at: datetime
    updated_at: datetime


class AuditRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    sequence_number: int
    organization_id: uuid.UUID
    budget_id: uuid.UUID
    entry_id: uuid.UUID | None
    actor_id: uuid.UUID
    action: str
    reason: str
    before: dict | None
    after: dict
    created_at: datetime


class CurrencySummary(BaseModel):
    currency: Currency
    planned_amount: str
    spent: str
    income: str
    remaining: str
    net: str
