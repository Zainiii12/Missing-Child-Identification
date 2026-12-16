"""Shared login, parent registration and administrator-managed accounts."""
import uuid

from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from auth import create_access_token, get_current_user, get_password_hash, require_admin, verify_password
from database import get_db
from models import Child, User
from schemas import AccountCreate, AccountStatus, Token, UserOut

router = APIRouter(tags=["Accounts"])


def token_for(user: User) -> Token:
    return Token(access_token=create_access_token(user), role=user.role, user=UserOut.model_validate(user))


async def create_account(data: AccountCreate, role: str, db: AsyncSession) -> User:
    user = User(
        name=data.name, username=data.username.lower(), role=role,
        password_hash=await run_in_threadpool(get_password_hash, data.password),
    )
    db.add(user)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(409, "This username is already in use.") from None
    return user


@router.post("/auth/login", response_model=Token)
async def login(
    form: OAuth2PasswordRequestForm = Depends(),
    db: AsyncSession = Depends(get_db),
):
    user = await db.scalar(select(User).where(User.username == form.username.strip().lower()))
    if not user or not user.active or not await run_in_threadpool(verify_password, form.password, user.password_hash):
        raise HTTPException(401, "Invalid username or password, or account disabled.")
    return token_for(user)


@router.post("/auth/signup", response_model=Token, status_code=201)
async def signup(data: AccountCreate, db: AsyncSession = Depends(get_db)):
    return token_for(await create_account(data, "parent", db))


@router.get("/auth/me", response_model=UserOut)
async def profile(user: User = Depends(get_current_user)):
    return user


@router.get("/users", response_model=list[UserOut], dependencies=[Depends(require_admin)])
async def list_users(db: AsyncSession = Depends(get_db)):
    return (await db.scalars(select(User).order_by(User.name, User.username))).all()


@router.post("/users/officers", response_model=UserOut, status_code=201, dependencies=[Depends(require_admin)])
async def create_officer(data: AccountCreate, db: AsyncSession = Depends(get_db)):
    return await create_account(data, "officer", db)


@router.patch("/users/{user_id}", response_model=UserOut, dependencies=[Depends(require_admin)])
async def set_account_status(user_id: uuid.UUID, data: AccountStatus, db: AsyncSession = Depends(get_db)):
    user = await db.get(User, user_id, with_for_update=True)
    if not user or user.role == "admin":
        raise HTTPException(404, "Account not found.")
    if user.active != data.active:
        user.active = data.active
        user.session_id = uuid.uuid4()
        if not user.active and user.role == "officer":
            await db.execute(update(Child).where(Child.officer_id == user.id).values(officer_id=None))
        await db.commit()
    return user
