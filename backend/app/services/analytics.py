"""Read-only aggregates and bounded previews for one authorized organization."""

from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy import and_, case, func, or_, select
from sqlalchemy.orm import Session

from app.models.event import Event
from app.models.inventory_item import InventoryItem
from app.models.participant import Participant
from app.models.registration import Registration
from app.models.task import Task
from app.schemas.analytics import (
    AnalyticsOverview,
    EventAnalytics,
    EventStatusCounts,
    InventoryAlert,
    InventoryAnalytics,
    OverdueTask,
    ParticipationAnalytics,
    TaskAnalytics,
    UpcomingEvent,
)


PREVIEW_LIMIT = 6


def organization_overview(db: Session, organization_id: UUID) -> AnalyticsOverview:
    now = datetime.now(timezone.utc)
    visible_event = and_(Event.organization_id == organization_id, Event.archived_at.is_(None))
    operational_event = and_(visible_event, Event.status != "cancelled")
    upcoming = and_(Event.status.in_(("planned", "active")), Event.start_at >= now)

    total, planned, active, completed, cancelled, upcoming_count = db.execute(
        select(
            func.count().filter(Event.status != "cancelled"),
            func.count().filter(Event.status == "planned"),
            func.count().filter(Event.status == "active"),
            func.count().filter(Event.status == "completed"),
            func.count().filter(Event.status == "cancelled"),
            func.count().filter(upcoming),
        ).select_from(Event).where(visible_event)
    ).one()
    schedule = db.execute(
        select(Event.id, Event.title, Event.start_at, Event.status)
        .where(visible_event, upcoming)
        .order_by(Event.start_at, Event.id)
        .limit(PREVIEW_LIMIT)
    ).mappings()

    # One directory row per participant, even when they register for multiple events.
    participants = db.scalar(
        select(func.count()).select_from(Participant).where(Participant.organization_id == organization_id)
    )
    sessions = (
        select(
            func.count().label("registered"),
            func.count().filter(Registration.attended_at <= now).label("attended"),
            and_(Event.status == "completed", Event.start_at <= now).label("completed"),
        )
        .select_from(Event)
        .join(Registration, Registration.event_id == Event.id)
        .join(Participant, Participant.id == Registration.participant_id)
        .where(operational_event, Participant.organization_id == organization_id, Registration.status == "registered")
        .group_by(Event.id)
        .subquery()
    )
    registrations, attended, eligible = db.execute(
        select(
            func.coalesce(func.sum(sessions.c.registered), 0),
            func.coalesce(func.sum(sessions.c.attended), 0),
            func.coalesce(func.sum(sessions.c.registered).filter(
                or_(sessions.c.completed, sessions.c.attended > 0)
            ), 0),
        )
    ).one()

    overdue = and_(Task.status != "done", Task.due_at < now)
    task_scope = select().select_from(Task).join(Event, Task.event_id == Event.id).where(operational_event)
    task_total, todo, in_progress, done, overdue_count = db.execute(
        task_scope.with_only_columns(
            func.count(),
            func.count().filter(Task.status == "todo"),
            func.count().filter(Task.status == "in_progress"),
            func.count().filter(Task.status == "done"),
            func.count().filter(overdue),
        )
    ).one()
    overdue_tasks = db.execute(
        task_scope.with_only_columns(Task.id, Task.event_id, Event.title.label("event_title"), Task.title, Task.due_at)
        .where(overdue)
        .order_by(Task.due_at, Task.id)
        .limit(PREVIEW_LIMIT)
    ).mappings()

    active_item = and_(InventoryItem.organization_id == organization_id, InventoryItem.archived.is_(False))
    low_stock = InventoryItem.current_quantity < InventoryItem.minimum_quantity
    out_of_stock = InventoryItem.current_quantity == 0
    warning = or_(low_stock, out_of_stock)
    items, low, out, warning_count = db.execute(
        select(
            func.count(),
            func.count().filter(low_stock),
            func.count().filter(out_of_stock),
            func.count().filter(warning),
        ).select_from(InventoryItem).where(active_item)
    ).one()
    alerts = db.execute(
        select(
            InventoryItem.id, InventoryItem.name, InventoryItem.unit,
            InventoryItem.current_quantity, InventoryItem.minimum_quantity,
        )
        .where(active_item, warning)
        .order_by(case((out_of_stock, 0), else_=1), InventoryItem.name, InventoryItem.id)
        .limit(PREVIEW_LIMIT)
    ).mappings()

    return AnalyticsOverview(
        organization_id=organization_id,
        as_of=now,
        events=EventAnalytics(
            operational_total=total, upcoming=upcoming_count,
            by_status=EventStatusCounts(planned=planned, active=active, completed=completed, cancelled=cancelled),
            schedule=[UpcomingEvent.model_validate(row) for row in schedule],
        ),
        participation=ParticipationAnalytics(
            participants=participants, active_registrations=registrations, attended=attended,
            attendance_eligible_registrations=eligible,
            attendance_percentage=round(100 * attended / eligible, 1) if eligible else None,
        ),
        tasks=TaskAnalytics(
            total=task_total, todo=todo, in_progress=in_progress, done=done, overdue=overdue_count,
            completion_percentage=round(100 * done / task_total, 1) if task_total else 0.0,
            overdue_tasks=[OverdueTask.model_validate(row) for row in overdue_tasks],
        ),
        inventory=InventoryAnalytics(
            active_items=items, low_stock=low, out_of_stock=out, warning_count=warning_count,
            alerts=[InventoryAlert.model_validate(row) for row in alerts],
        ),
    )
