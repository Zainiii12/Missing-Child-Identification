"""
Register router — POST /register
Accepts child info + face image, detects face, generates embedding, stores to DB.
"""
import uuid
import logging

import cv2
import numpy as np
import aiofiles
from pathlib import Path
from fastapi import APIRouter, BackgroundTasks, Depends, UploadFile, File, Form, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from database import get_db
from models import Child, User
from auth import get_current_user, require_admin, require_investigator
from cases import get_case, photo_path, NEXT_STATUSES
from schemas import Assignment, ChildOut
from utils.notifications import send_email_alert, send_sms_alert
from services.face_recognition import extract_embeddings
from utils.image_validation import validate_image
from config import settings

router = APIRouter(prefix="/register", tags=["Registration"])
logger = logging.getLogger(__name__)


@router.post("/", response_model=ChildOut, status_code=status.HTTP_201_CREATED)
async def register_child(
    name: str = Form(..., min_length=2, max_length=255),
    age: int = Form(..., ge=0, le=18),
    gender: str = Form(...),
    location: str = Form(..., min_length=1, max_length=500),
    phone: str = Form(..., min_length=1, max_length=20),
    email: str | None = Form(None, max_length=255),
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """File a report for the signed-in account."""
    # Validate gender
    gender = gender.lower()
    if gender not in ("male", "female", "other"):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="gender must be 'male', 'female', or 'other'",
        )

    # Read and validate image
    image_bytes = await file.read()
    validate_image(image_bytes, file.filename)

    # Generate 512-dim ArcFace embedding via InsightFace
    nparr = np.frombuffer(image_bytes, np.uint8)
    img_cv = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    
    if img_cv is None:
        raise HTTPException(status_code=400, detail="Could not decode image.")
    
    embeddings = extract_embeddings(img_cv)
    
    if len(embeddings) == 0:
        raise HTTPException(status_code=400, detail="No face detected in the image.")
    if len(embeddings) > 1:
        raise HTTPException(status_code=400, detail="Multiple faces detected. Please provide an image with only the missing child.")
        
    arcface_embedding = embeddings[0]
    upload_dir = Path(settings.UPLOAD_DIR)
    upload_dir.mkdir(parents=True, exist_ok=True)
    file_ext = file.filename.rsplit(".", 1)[-1].lower()
    file_id = uuid.uuid4().hex
    file_path = upload_dir / f"{file_id}.{file_ext}"
    # Save to database
    child = Child(
        name=name,
        age=age,
        gender=gender,
        last_seen_location=location,
        contact_number=phone,
        contact_email=email,
        image_path=str(file_path),
        arcface_embedding=arcface_embedding,
        reporter_id=user.id,
        officer_id=user.id if user.role == "officer" else None,
        status="pending_verification",
    )
    try:
        async with aiofiles.open(file_path, "wb") as f:
            await f.write(image_bytes)
        db.add(child)
        await db.commit()
    except Exception:
        file_path.unlink(missing_ok=True)
        raise
    return child


@router.patch("/{child_id}/assignment", response_model=ChildOut)
async def assign_officer(
    child_id: uuid.UUID,
    assignment: Assignment,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin),
):
    if assignment.officer_id:
        officer = await db.get(User, assignment.officer_id, with_for_update=True)
        if not officer or not officer.active or officer.role != "officer":
            raise HTTPException(422, "Select an active police officer.")
    child = await get_case(db, admin, child_id, for_update=True)
    child.officer_id = assignment.officer_id
    await db.flush()
    await db.refresh(child)
    await db.commit()
    return child


@router.patch("/{child_id}/status", response_model=ChildOut)
async def update_child_status(
    child_id: uuid.UUID,
    background: BackgroundTasks,
    new_status: str = Form(...),
    finder_name: str | None = Form(None, max_length=120),
    finder_phone: str | None = Form(None, max_length=30),
    finder_email: str | None = Form(None, max_length=255),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_investigator),
):
    child = await get_case(db, user, child_id, for_update=True)
    if new_status not in NEXT_STATUSES:
        raise HTTPException(422, "Unknown case status.")
    if new_status not in NEXT_STATUSES[child.status]:
        raise HTTPException(409, "This action is unavailable for the current case status. Refresh the case.")
    child.status = new_status
    # A reviewer must explicitly flag a candidate before the family is contacted.
    if new_status == "possible_match" and finder_name and finder_phone and finder_email and not child.alert_sent:
        if child.contact_email:
            background.add_task(send_email_alert, child.contact_email, child.name, finder_name, finder_phone, finder_email)
        if child.contact_number:
            background.add_task(send_sms_alert, child.contact_number)
        child.alert_sent = True
    if new_status == "under_investigation":
        child.alert_sent = False
    await db.flush()
    await db.refresh(child)
    await db.commit()
    return child


@router.delete("/{child_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_child_case(
    child_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin),
):
    child = await get_case(db, admin, child_id, for_update=True)
    await db.delete(child)
    await db.commit()
    try:
        photo_path(child).unlink(missing_ok=True)
    except HTTPException:
        pass  # This legacy report no longer has a photo.
    except OSError as error:
        logger.warning("Could not delete photo for %s: %s", child_id, error)
