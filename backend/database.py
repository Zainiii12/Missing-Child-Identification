"""
SQLAlchemy async engine and session factory.
Also registers the pgvector type.
"""

from sqlalchemy.pool import NullPool
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    create_async_engine,
    async_sessionmaker,
)
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy import text
from pgvector.sqlalchemy import Vector  # noqa: F401
from config import settings


engine = create_async_engine(
    settings.DATABASE_URL,
    echo=settings.DEBUG,
    poolclass=NullPool,
    connect_args={
        "statement_cache_size": 0,
        "prepared_statement_cache_size": 0,
    },
)

AsyncSessionLocal = async_sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False,
)


class Base(DeclarativeBase):
    pass


async def get_db() -> AsyncSession:
    """FastAPI dependency that yields a DB session."""
    async with AsyncSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()


async def init_db():
    """Upgrade existing installations and bootstrap the configured admin atomically."""
    from auth import ensure_admin

    async with engine.begin() as conn:
        await conn.execute(text("SELECT pg_advisory_xact_lock(hashtext('mcis_schema'))"))
        await conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
        await conn.run_sync(Base.metadata.create_all)
        # SQLAlchemy create_all only creates missing tables. Older reports have no owner.
        await conn.execute(text("""
            ALTER TABLE children
                ADD COLUMN IF NOT EXISTS reporter_id uuid REFERENCES users(id),
                ADD COLUMN IF NOT EXISTS officer_id uuid REFERENCES users(id),
                ALTER COLUMN status SET DEFAULT 'pending_verification',
                DROP CONSTRAINT IF EXISTS children_status_check
        """))
        await conn.execute(text("UPDATE children SET status = 'under_investigation' WHERE status = 'missing'"))
        await conn.execute(text("""
            DO $$
            BEGIN
                IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'children'::regclass
                               AND conname = 'case_status_check') THEN
                    ALTER TABLE children ADD CONSTRAINT case_status_check CHECK
                        (status IN ('pending_verification','under_investigation','possible_match','found','closed'));
                END IF;
            END $$
        """))
        await conn.execute(text("CREATE INDEX IF NOT EXISTS ix_children_reporter_id ON children (reporter_id)"))
        await conn.execute(text("CREATE INDEX IF NOT EXISTS ix_children_officer_id ON children (officer_id)"))
        async with AsyncSession(bind=conn) as session:
            await ensure_admin(session)
            await session.commit()
