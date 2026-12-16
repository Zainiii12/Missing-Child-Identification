"""Scoped case tracking and administrator statistics."""
import uuid

from fastapi import APIRouter, Depends, Query
from fastapi.responses import FileResponse
from sqlalchemy import String, cast, desc, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from auth import get_current_user, require_admin
from cases import get_case, photo_path, visible_cases
from database import get_db
from models import Child, SearchLog, User
from schemas import ChildOut, ReportsResponse

router = APIRouter(tags=["Reports"])


@router.get("/children", response_model=list[ChildOut])
async def list_children(
    status: str | None = None,
    q: str = Query("", max_length=255),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    query = visible_cases(user)
    if q.strip():
        term = q.strip().lower()
        query = query.where(or_(
            cast(Child.id, String).startswith(term, autoescape=True),
            func.lower(Child.name).contains(term, autoescape=True),
        ))
    if status:
        query = query.where(Child.status == status)
    query = query.order_by(desc(Child.created_at), Child.id).offset(skip).limit(limit)
    return (await db.scalars(query)).all()


@router.get("/children/{case_id}", response_model=ChildOut)
async def track_case(case_id: uuid.UUID, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    return await get_case(db, user, case_id)


@router.get("/children/{case_id}/photo")
async def case_photo(case_id: uuid.UUID, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    child = await get_case(db, user, case_id)
    return FileResponse(photo_path(child), headers={"Cache-Control": "private, no-store"})


@router.get("/reports", response_model=ReportsResponse, dependencies=[Depends(require_admin)])
async def get_reports(db: AsyncSession = Depends(get_db)):
    total, found = (await db.execute(select(
        func.count(Child.id),
        func.count(Child.id).filter(Child.status.in_(("found", "closed"))),
    ))).one()
    searches, matches = (await db.execute(select(
        func.count(SearchLog.id),
        func.count(SearchLog.id).filter(SearchLog.match_found),
    ))).one()
    logs = await db.scalars(select(SearchLog).order_by(desc(SearchLog.searched_at)).limit(20))
    children = await db.scalars(select(Child).order_by(desc(Child.created_at)).limit(100))
    return ReportsResponse(
        total_children=total, missing_count=total - found, found_count=found,
        total_searches=searches, matches_found=matches, recent_searches=logs.all(),
        children=children.all(),
    )
