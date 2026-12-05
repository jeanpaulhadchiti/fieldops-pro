from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel


class EventStatusCounts(BaseModel):
    planned: int
    active: int
    completed: int
    cancelled: int


class UpcomingEvent(BaseModel):
    id: UUID
    title: str
    start_at: datetime
    status: Literal["planned", "active"]


class EventAnalytics(BaseModel):
    operational_total: int
    upcoming: int
    by_status: EventStatusCounts
    schedule: list[UpcomingEvent]


class ParticipationAnalytics(BaseModel):
    participants: int
    active_registrations: int
    attended: int
    attendance_eligible_registrations: int
    attendance_percentage: float | None


class OverdueTask(BaseModel):
    id: UUID
    event_id: UUID
    event_title: str
    title: str
    due_at: datetime


class TaskAnalytics(BaseModel):
    total: int
    todo: int
    in_progress: int
    done: int
    overdue: int
    completion_percentage: float
    overdue_tasks: list[OverdueTask]


class InventoryAlert(BaseModel):
    id: UUID
    name: str
    unit: str
    current_quantity: Decimal
    minimum_quantity: Decimal


class InventoryAnalytics(BaseModel):
    active_items: int
    low_stock: int
    out_of_stock: int
    warning_count: int
    alerts: list[InventoryAlert]


class AnalyticsOverview(BaseModel):
    organization_id: UUID
    as_of: datetime
    events: EventAnalytics
    participation: ParticipationAnalytics
    tasks: TaskAnalytics
    inventory: InventoryAnalytics
