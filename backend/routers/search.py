"""
Search router — POST /search
Upload a found child's photo, detect face, generate embedding, search for matches.
"""
import uuid
import logging
import aiofiles
from pathlib import Path
from fastapi import APIRouter, Depends, UploadFile, File, Request
from sqlalchemy.ext.asyncio import AsyncSession

from database import get_db
from models import SearchLog, User
from auth import require_investigator

from schemas import SearchResult, SearchMatch, ChildOut
from services.face_recognition import extract_embeddings
from services.similarity import find_similar_children_hybrid
from utils.image_validation import validate_image
from config import settings
import cv2
import numpy as np

router = APIRouter(prefix="/search", tags=["Search"])
logger = logging.getLogger(__name__)


@router.post("/", response_model=SearchResult)
async def search_child(
    request: Request,
    image: UploadFile = File(...),
    user: User = Depends(require_investigator),
    db: AsyncSession = Depends(get_db),
):
    """Search verified cases within the investigator's assignment scope."""
    # Read and validate image
    image_bytes = await image.read()
    validate_image(image_bytes, image.filename)

    # Generate 512-dim ArcFace embedding via InsightFace
    nparr = np.frombuffer(image_bytes, np.uint8)
    img_cv = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    
    if img_cv is None:
        return SearchResult(match_found=False, matches=[], message="Invalid image format.")
    
    embeddings = extract_embeddings(img_cv)
    
    if len(embeddings) == 0:
        return SearchResult(
            match_found=False, 
            matches=[], 
            message="No face detected. Please use a clear front-face image."
        )
    if len(embeddings) > 1:
        return SearchResult(
            match_found=False, 
            matches=[], 
            message="Multiple faces detected. Please use an image with only the missing child."
        )
        
    arcface_embedding = embeddings[0]

    matches_data = await find_similar_children_hybrid(
        db, arcface_embedding, officer_id=user.id if user.role == "officer" else None
    )

    # Save query image
    upload_dir = Path(settings.UPLOAD_DIR) / "queries"
    upload_dir.mkdir(parents=True, exist_ok=True)
    file_ext = image.filename.rsplit(".", 1)[-1].lower()
    query_file = upload_dir / f"query_{uuid.uuid4().hex}.{file_ext}"
    # Build response
    match_found = len(matches_data) > 0
    matches = []
    matched_child_id = None
    best_confidence = None

    for m in matches_data:
        child_out = ChildOut.model_validate(m)
        matches.append(SearchMatch(
            child=child_out,
            confidence=m["confidence"],
            similarity_score=m["similarity_score"],
            match_source=m["match_source"]
        ))
        if matched_child_id is None:
            matched_child_id = m["id"]
            best_confidence = m["confidence"]

    # Log search
    ip_address = request.client.host if request.client else None
    log_entry = SearchLog(
        query_image_path=str(query_file),
        matched_child_id=matched_child_id,
        confidence_score=best_confidence,
        match_found=match_found,
        ip_address=ip_address,
    )
    db.add(log_entry)

    try:
        async with aiofiles.open(query_file, "wb") as f:
            await f.write(image_bytes)
        await db.commit()
    except Exception:
        query_file.unlink(missing_ok=True)
        raise

    if match_found:
        best_match = matches[0]
        logger.info(f"MATCH FOUND: {best_match.child.name} | Distance: {best_match.similarity_score:.4f} | Confidence: {best_match.confidence}%")
        message = f"Found {len(matches)} potential match(es). Best match: {matches[0].child.name} ({matches[0].confidence:.1f}% confidence)"
    else:
        logger.info("NO MATCH FOUND above similarity threshold.")
        message = "No matching case found among the verified reports available to you."

    return SearchResult(match_found=match_found, matches=matches, message=message)
