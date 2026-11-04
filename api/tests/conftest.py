"""
Shared fixtures for Scrollbase tests.

All async fixtures and tests use asyncio_mode=auto (set in pytest.ini).
The MockPool/MockConnection replaces asyncpg so tests run without a real DB.
"""
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from unittest.mock import AsyncMock, patch

import pytest
from httpx import ASGITransport, AsyncClient

NOW = datetime.now(timezone.utc)
REEL_ID = uuid.UUID("11111111-1111-1111-1111-111111111111")
JOB_ID  = uuid.UUID("22222222-2222-2222-2222-222222222222")
PAGE_ID = uuid.UUID("33333333-3333-3333-3333-333333333333")


# ── Helpers ───────────────────────────────────────────────────────────────────

def fake_reel(**overrides) -> dict:
    row = {
        "id": REEL_ID,
        "shortcode": "abc123",
        "url": "https://www.instagram.com/reel/abc123/",
        "media_type": "reel",
        "author": None,
        "caption": None,
        "taken_at": None,
        "title": "Test Reel",
        "summary": "A test summary.",
        "transcript": None,
        "ocr_text": None,
        "category_id": None,
        "language": None,
        "duration_seconds": None,
        "thumbnail_path": None,
        "video_path": None,
        "created_at": NOW,
        "processed_at": None,
        "entities": None,
        "recipe": None,
        "guide": None,
        "notes": None,
    }
    row.update(overrides)
    return row


def fake_job(**overrides) -> dict:
    row = {
        "id": JOB_ID,
        "reel_id": REEL_ID,
        "status": "pending",
        "error": None,
        "created_at": NOW,
        "updated_at": NOW,
    }
    row.update(overrides)
    return row


# ── Mock DB ───────────────────────────────────────────────────────────────────

class MockConnection:
    """Minimal asyncpg Connection stub."""

    def __init__(self):
        self.fetch       = AsyncMock(return_value=[])
        self.fetchrow    = AsyncMock(return_value=None)
        self.fetchval    = AsyncMock(return_value=None)
        self.execute     = AsyncMock(return_value="DELETE 0")
        self.executemany = AsyncMock(return_value=None)

    @asynccontextmanager
    async def transaction(self):
        yield self


class MockPool:
    """Minimal asyncpg Pool stub."""

    def __init__(self, conn: MockConnection):
        self._conn = conn

    @asynccontextmanager
    async def acquire(self):
        yield self._conn

    async def close(self):
        pass


@pytest.fixture
def mock_conn() -> MockConnection:
    return MockConnection()


@pytest.fixture
def mock_pool(mock_conn: MockConnection) -> MockPool:
    return MockPool(mock_conn)


# ── FastAPI test client ───────────────────────────────────────────────────────

@pytest.fixture
async def client(mock_pool: MockPool):
    """
    httpx AsyncClient wired to the FastAPI app.

    ASGITransport does not trigger the ASGI lifespan, so we set app.state.db
    directly rather than going through create_pool / init_db.
    """
    from main import app

    app.state.db = mock_pool
    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://test",
    ) as ac:
        yield ac
