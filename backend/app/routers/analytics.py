from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models.membership import Membership
from app.models.user import User
from app.schemas.analytics import AnalyticsOverview
from app.services.analytics import organization_overview


router = APIRouter(prefix="/api/v1/analytics", tags=["Analytics"])


@router.get("/overview", response_model=AnalyticsOverview)
def get_overview(
    organization_id: UUID,
    response: Response,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AnalyticsOverview:
    membership_id = db.scalar(
        select(Membership.id).where(
            Membership.organization_id == organization_id,
            Membership.user_id == user.id,
            Membership.status == "active",
        )
    )
    if membership_id is None:
        raise HTTPException(status_code=404, detail="Organization not found")

    response.headers["Cache-Control"] = "private, no-store"
    return organization_overview(db, organization_id)
