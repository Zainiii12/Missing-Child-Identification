"""Account authentication and per-request role checks."""
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import Depends, HTTPException
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from config import settings
from database import get_db
from models import User

pwd_context = CryptContext(schemes=["pbkdf2_sha256"], pbkdf2_sha256__rounds=600000)
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)


def get_password_hash(password: str) -> str:
    return pwd_context.hash(password)


async def ensure_admin(db: AsyncSession):
    """Keep the configured administrator available across upgrades."""
    username = settings.ADMIN_USERNAME.strip().lower()
    admin = await db.scalar(select(User).where(User.role == "admin"))
    if admin is None:
        db.add(User(name="Administrator", username=username, role="admin",
                    password_hash=get_password_hash(settings.ADMIN_PASSWORD)))
    elif admin.username != username or not verify_password(settings.ADMIN_PASSWORD, admin.password_hash):
        admin.username = username
        admin.password_hash = get_password_hash(settings.ADMIN_PASSWORD)
        admin.session_id = uuid.uuid4()
    await db.flush()


def create_access_token(user: User) -> str:
    claims = {
        "sub": str(user.id),
        "sid": str(user.session_id),
        "role": user.role,
        "exp": datetime.now(timezone.utc) + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES),
    }
    return jwt.encode(claims, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


async def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    invalid = HTTPException(401, "Please sign in again.", headers={"WWW-Authenticate": "Bearer"})
    try:
        claims = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM],
                            options={"require_exp": True})
        user_id = uuid.UUID(claims["sub"])
    except (JWTError, KeyError, ValueError, TypeError, AttributeError):
        raise invalid from None

    user = await db.get(User, user_id)
    if (not user or not user.active or claims.get("sid") != str(user.session_id)
            or claims.get("role") != user.role):
        raise invalid
    return user


async def require_admin(user: User = Depends(get_current_user)) -> User:
    if user.role != "admin":
        raise HTTPException(403, "Administrator access required.")
    return user


async def require_investigator(user: User = Depends(get_current_user)) -> User:
    if user.role not in ("officer", "admin"):
        raise HTTPException(403, "Officer or administrator access required.")
    return user
