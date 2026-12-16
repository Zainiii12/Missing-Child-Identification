"""
Pydantic schemas for request/response validation.
"""
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, validator
from typing import Annotated, Literal, Optional
from datetime import datetime
import uuid


# ── Child ──────────────────────────────────────────────────────────────────────

class ChildCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=255, example="Ravi Kumar")
    age: int = Field(..., ge=0, le=18, example=8)
    gender: str = Field(..., example="male")
    last_seen_location: str = Field(..., min_length=3, max_length=500, example="Delhi, India")
    contact_number: str = Field(..., min_length=7, max_length=20, example="+91-9876543210")
    contact_email: Optional[str] = Field(None, example="parent@example.com")


    @validator("gender")
    def validate_gender(cls, v):
        if v.lower() not in ("male", "female", "other"):
            raise ValueError("gender must be 'male', 'female', or 'other'")
        return v.lower()


class ChildOut(BaseModel):
    id: uuid.UUID
    name: str
    age: int
    gender: str
    last_seen_location: str
    contact_number: str
    contact_email: Optional[str] = None

    image_path: Optional[str]
    status: str
    reporter_id: uuid.UUID | None = None
    officer_id: uuid.UUID | None = None
    updated_at: datetime
    created_at: datetime
    warning: Optional[str] = None

    class Config:
        from_attributes = True


class Assignment(BaseModel):
    officer_id: uuid.UUID | None


# ── Search ─────────────────────────────────────────────────────────────────────

class SearchMatch(BaseModel):
    child: ChildOut
    confidence: float = Field(..., description="Confidence percentage (0–100)")
    similarity_score: float = Field(..., description="Raw cosine similarity (0–1)")
    match_source: str = Field(..., description="The model that produced the match (custom/arcface)")


class SearchResult(BaseModel):
    match_found: bool
    matches: list[SearchMatch] = []
    message: str


# ── Auth ───────────────────────────────────────────────────────────────────────

class AccountCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=120)]
    username: Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^[a-zA-Z0-9_.@-]{3,100}$")]
    password: str = Field(min_length=8, max_length=128)


class AccountStatus(BaseModel):
    active: bool


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    name: str
    username: str
    role: Literal["parent", "officer", "admin"]
    active: bool


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    role: str
    user: UserOut


# ── Reports ────────────────────────────────────────────────────────────────────

class SearchLogOut(BaseModel):
    id: uuid.UUID
    matched_child_id: Optional[uuid.UUID]
    confidence_score: Optional[float]
    match_found: bool
    searched_at: datetime
    ip_address: Optional[str]

    class Config:
        from_attributes = True


class ReportsResponse(BaseModel):
    total_children: int
    missing_count: int
    found_count: int
    total_searches: int
    matches_found: int
    recent_searches: list[SearchLogOut]
    children: list[ChildOut]
