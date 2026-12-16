"""Case visibility and workflow shared by the registry and AI search."""
import uuid
from pathlib import Path

from fastapi import HTTPException
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from config import settings
from models import Child, User

NEXT_STATUSES = {
    "pending_verification": {"under_investigation"},
    "under_investigation": {"possible_match"},
    "possible_match": {"under_investigation", "found"},
    "found": {"closed"},
    "closed": set(),
}


def visible_cases(user: User, *, investigate: bool = False):
    cases = select(Child)
    if user.role == "admin":
        return cases
    if user.role == "officer":
        assigned = Child.officer_id == user.id
        if investigate:
            return cases.where(assigned)
        return cases.where(or_(assigned, Child.reporter_id == user.id))
    if user.role == "parent" and not investigate:
        return cases.where(Child.reporter_id == user.id)
    raise HTTPException(403, "Case access denied.")


async def get_case(db: AsyncSession, user: User, case_id: uuid.UUID, *, for_update: bool = False):
    query = visible_cases(user, investigate=for_update).where(Child.id == case_id)
    if for_update:
        query = query.with_for_update()
    child = await db.scalar(query)
    if child is None:
        raise HTTPException(404, "Case not found.")
    return child


def photo_path(child: Child) -> Path:
    if not child.image_path:
        raise HTTPException(404, "Photo not found.")
    # Older installations stored full Windows or container paths.
    filename = child.image_path.replace("\\", "/").rsplit("/", 1)[-1]
    root = Path(settings.UPLOAD_DIR).resolve()
    path = (root / filename).resolve()
    if path.parent != root or not path.is_file():
        raise HTTPException(404, "Photo not found.")
    return path
