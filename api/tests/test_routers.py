"""
Integration-style tests for all FastAPI routers.

The database pool is replaced by MockPool from conftest.py, so no real
Postgres instance is required.  The Anthropic client is patched where needed.
"""
import uuid
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from tests.conftest import REEL_ID, JOB_ID, PAGE_ID, NOW, fake_reel, fake_job


# ── /health ───────────────────────────────────────────────────────────────────

async def test_health_ok(client, mock_conn):
    mock_conn.fetchval.return_value = 1  # SELECT 1

    resp = await client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok", "db": "ok"}


async def test_health_db_error(client, mock_conn):
    mock_conn.fetchval.side_effect = RuntimeError("connection refused")

    resp = await client.get("/health")
    assert resp.status_code == 503
    body = resp.json()
    assert body["status"] == "degraded"


# ── GET /reels ────────────────────────────────────────────────────────────────

async def test_list_reels_empty(client, mock_conn):
    mock_conn.fetchval.return_value = 0
    mock_conn.fetch.return_value = []

    resp = await client.get("/reels")
    assert resp.status_code == 200
    assert resp.json() == []
    assert resp.headers["x-total-count"] == "0"


async def test_list_reels_returns_items(client, mock_conn):
    mock_conn.fetchval.return_value = 1          # total count
    mock_conn.fetch.side_effect = [
        [fake_reel()],  # reels query
        [],             # tags for that reel
    ]

    resp = await client.get("/reels")
    assert resp.status_code == 200
    data = resp.json()
    assert len(data) == 1
    assert data[0]["id"] == str(REEL_ID)
    assert resp.headers["x-total-count"] == "1"


async def test_list_reels_filters_by_media_type(client, mock_conn):
    mock_conn.fetchval.return_value = 0
    mock_conn.fetch.return_value = []

    resp = await client.get("/reels?media_type=photo")
    assert resp.status_code == 200
    # media_type filter was applied — check that the fetchval call received it
    call_args = mock_conn.fetchval.call_args
    assert "photo" in str(call_args)


# ── GET /reels/{id} ───────────────────────────────────────────────────────────

async def test_get_reel_found(client, mock_conn):
    mock_conn.fetchrow.return_value = fake_reel()
    mock_conn.fetch.return_value = [  # tags
        {"reel_id": REEL_ID, "name": "fitness"},
        {"reel_id": REEL_ID, "name": "health"},
    ]

    resp = await client.get(f"/reels/{REEL_ID}")
    assert resp.status_code == 200
    body = resp.json()
    assert body["id"] == str(REEL_ID)
    assert body["title"] == "Test Reel"
    assert "fitness" in body["tags"]


async def test_get_reel_not_found(client, mock_conn):
    mock_conn.fetchrow.return_value = None

    resp = await client.get(f"/reels/{uuid.uuid4()}")
    assert resp.status_code == 404


# ── PATCH /reels/{id} ────────────────────────────────────────────────────────

async def test_patch_reel_updates_title(client, mock_conn):
    updated = fake_reel(title="Updated Title")
    mock_conn.fetchrow.return_value = updated
    mock_conn.fetch.return_value = []  # tags

    resp = await client.patch(f"/reels/{REEL_ID}", json={"title": "Updated Title"})
    assert resp.status_code == 200
    assert resp.json()["title"] == "Updated Title"


async def test_patch_reel_empty_body_returns_400(client):
    resp = await client.patch(f"/reels/{REEL_ID}", json={})
    assert resp.status_code == 400


async def test_patch_reel_not_found(client, mock_conn):
    mock_conn.fetchrow.return_value = None

    resp = await client.patch(f"/reels/{uuid.uuid4()}", json={"title": "X"})
    assert resp.status_code == 404


# ── DELETE /reels/{id} ───────────────────────────────────────────────────────

async def test_delete_reel_success(client, mock_conn):
    mock_conn.execute.return_value = "DELETE 1"

    resp = await client.delete(f"/reels/{REEL_ID}")
    assert resp.status_code == 204


async def test_delete_reel_not_found(client, mock_conn):
    mock_conn.execute.return_value = "DELETE 0"

    resp = await client.delete(f"/reels/{uuid.uuid4()}")
    assert resp.status_code == 404


# ── GET /reels/{id}/thumbnail ─────────────────────────────────────────────────

async def test_thumbnail_not_found_reel(client, mock_conn):
    mock_conn.fetchrow.return_value = None

    resp = await client.get(f"/reels/{uuid.uuid4()}/thumbnail")
    assert resp.status_code == 404


async def test_thumbnail_no_path_set(client, mock_conn):
    mock_conn.fetchrow.return_value = {"thumbnail_path": None}

    resp = await client.get(f"/reels/{REEL_ID}/thumbnail")
    assert resp.status_code == 404


async def test_thumbnail_path_traversal_rejected(client, mock_conn, tmp_path):
    """Thumbnail paths outside DATA_DIR must be rejected with 403."""
    data_dir = tmp_path / "data"
    outside_file = tmp_path / "secret.jpg"  # sibling of data_dir, not inside it
    outside_file.write_bytes(b"\xff\xd8\xff")

    mock_conn.fetchrow.return_value = {"thumbnail_path": str(outside_file)}

    with patch("routers.reels.settings") as mock_cfg:
        mock_cfg.data_dir = str(data_dir)
        resp = await client.get(f"/reels/{REEL_ID}/thumbnail")

    assert resp.status_code == 403


# ── POST /ingest (extension upload) ───────────────────────────────────────────

import json as _json


def _upload(meta: dict, files=(("files", ("00.mp4", b"mp4bytes", "video/mp4")),)):
    return {
        "data": {"meta": _json.dumps(meta)},
        "files": [("thumbnail", ("thumb.jpg", b"jpg", "image/jpeg")), *files],
    }


_META = {"shortcode": "DcBabc123", "media_type": "reel", "author": "chef", "caption": "pasta", "taken_at": 1760000000}


async def test_ingest_saves_media_and_queues_job(client, mock_conn, tmp_path):
    """The pipeline only reads media from disk, so ingest must write it there before queuing."""
    mock_conn.fetchval.side_effect = ["inserted", JOB_ID]

    with patch("config.settings.data_dir", str(tmp_path)):
        resp = await client.post("/ingest", **_upload(_META))

    assert resp.status_code == 202
    assert resp.json()["job_id"] == str(JOB_ID)
    folder = tmp_path / "media" / resp.json()["reel_id"]
    assert (folder / "thumb.jpg").read_bytes() == b"jpg"
    assert (folder / "00.mp4").read_bytes() == b"mp4bytes"


async def test_ingest_keeps_carousel_order(client, mock_conn, tmp_path):
    """Carousel files are numbered in upload order so OCR/transcripts follow the post's order."""
    mock_conn.fetchval.side_effect = ["inserted", JOB_ID]
    files = (
        ("files", ("a.jpg", b"first", "image/jpeg")),
        ("files", ("b.mp4", b"second", "video/mp4")),
    )
    with patch("config.settings.data_dir", str(tmp_path)):
        resp = await client.post("/ingest", **_upload({**_META, "media_type": "carousel"}, files))

    folder = tmp_path / "media" / resp.json()["reel_id"]
    assert (folder / "00.jpg").read_bytes() == b"first"
    assert (folder / "01.mp4").read_bytes() == b"second"


async def test_ingest_duplicate_returns_409_and_removes_files(client, mock_conn, tmp_path):
    """A second upload of the same post must not leave orphaned media on disk."""
    mock_conn.fetchval.side_effect = [None]  # ON CONFLICT DO NOTHING → no row

    with patch("config.settings.data_dir", str(tmp_path)):
        resp = await client.post("/ingest", **_upload(_META))

    assert resp.status_code == 409
    assert list((tmp_path / "media").iterdir()) == []


async def test_ingest_rejects_unsafe_shortcode(client):
    resp = await client.post("/ingest", **_upload({**_META, "shortcode": "../../etc"}))
    assert resp.status_code == 422


async def test_ingest_rejects_unknown_media_type(client):
    resp = await client.post("/ingest", **_upload({**_META, "media_type": "story"}))
    assert resp.status_code == 422


async def test_ingest_rejects_non_media_file(client):
    resp = await client.post("/ingest", **_upload(_META, (("files", ("x.exe", b"MZ", "application/octet-stream")),)))
    assert resp.status_code == 422


async def test_ingest_stores_note_from_save_card(client, mock_conn, tmp_path):
    """The note is what the user typed when saving; dropping it loses their only input."""
    mock_conn.fetchval.side_effect = ["inserted", JOB_ID]

    with patch("config.settings.data_dir", str(tmp_path)):
        await client.post("/ingest", **_upload({**_META, "note": "try this sauce"}))

    insert_args = mock_conn.fetchval.call_args_list[0].args
    assert insert_args[-1] == "try this sauce"


# ── POST /ingest/page ─────────────────────────────────────────────────────────

_PAGE = {"kind": "article", "url": "https://blog.example/post", "title": "Indexes", "text": "B-trees...", "note": "read later"}


async def test_page_ingest_queues_text_only_item(client, mock_conn):
    """Pages carry no media: title + text must reach the caption the pipeline categorises and embeds."""
    mock_conn.fetchval.side_effect = [REEL_ID, JOB_ID]

    resp = await client.post("/ingest/page", json=_PAGE)

    assert resp.status_code == 202
    _, key, url, kind, caption, note = mock_conn.fetchval.call_args_list[0].args
    assert (url, kind, caption, note) == (_PAGE["url"], "article", "Indexes\n\nB-trees...", "read later")


async def test_page_ingest_duplicate_returns_409(client, mock_conn):
    mock_conn.fetchval.side_effect = [None]
    resp = await client.post("/ingest/page", json=_PAGE)
    assert resp.status_code == 409


async def test_page_ingest_rejects_non_http_url(client):
    """The library links back to the saved URL; a javascript: URL there would be clickable."""
    resp = await client.post("/ingest/page", json={**_PAGE, "url": "javascript:alert(1)"})
    assert resp.status_code == 422


def test_page_key_dedupes_articles_by_url_but_keeps_distinct_quotes():
    """Re-saving an article must 409, but two passages from one page are two items."""
    from routers.ingest import page_key
    url = "https://blog.example/post"
    assert page_key("article", url, "a") == page_key("article", url, "b")
    assert page_key("quote", url, "a") != page_key("quote", url, "b")
    assert page_key("article", url, "a") != page_key("quote", url, "a")


# ── POST /ingest/known ────────────────────────────────────────────────────────

async def test_known_returns_existing_shortcodes(client, mock_conn):
    """The extension stops paging when a whole page is known, so this must be exact."""
    mock_conn.fetch.return_value = [{"shortcode": "aaa111"}]

    resp = await client.post("/ingest/known", json={"shortcodes": ["aaa111", "bbb222"]})
    assert resp.status_code == 200
    assert resp.json() == {"known": ["aaa111"]}


# ── GET /jobs/{id} ────────────────────────────────────────────────────────────

async def test_get_job_found(client, mock_conn):
    mock_conn.fetchrow.return_value = fake_job()

    resp = await client.get(f"/jobs/{JOB_ID}")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "pending"
    assert body["id"] == str(JOB_ID)


async def test_get_job_not_found(client, mock_conn):
    mock_conn.fetchrow.return_value = None

    resp = await client.get(f"/jobs/{uuid.uuid4()}")
    assert resp.status_code == 404


async def test_get_job_stats(client, mock_conn):
    mock_conn.fetch.return_value = [
        {"status": "done", "n": 10},
        {"status": "failed", "n": 2},
    ]

    resp = await client.get("/jobs/stats")
    assert resp.status_code == 200
    body = resp.json()
    assert body["done"] == 10
    assert body["failed"] == 2
    assert body["pending"] == 0   # defaults to 0 when absent


async def test_reset_stuck_jobs(client, mock_conn):
    mock_conn.execute.return_value = "UPDATE 3"

    resp = await client.post("/jobs/reset-stuck")
    assert resp.status_code == 200
    assert resp.json()["reset"] == 3


# ── POST /knowledge/ask ───────────────────────────────────────────────────────

async def test_knowledge_ask_no_content(client, mock_conn):
    mock_conn.fetch.return_value = []  # no chunks

    with patch("services.rag.embed", AsyncMock(return_value=[0.0] * 384)):
        resp = await client.post("/knowledge/ask", json={"question": "What is fitness?"})

    assert resp.status_code == 200
    body = resp.json()
    assert body["chunks_used"] == 0
    assert body["sources"] == []


async def test_knowledge_ask_returns_answer(client, mock_conn):
    chunk = {
        "reel_id": str(REEL_ID),
        "content": "Exercise daily for health.",
        "chunk_index": 0,
        "title": "Fitness tips",
        "url": "https://example.com",
        "author": "coach",
        "similarity": 0.95,
    }
    mock_conn.fetch.return_value = [chunk]

    fake_msg = MagicMock()
    fake_msg.content = [MagicMock(text="Exercise every day!")]

    with patch("services.rag.embed", AsyncMock(return_value=[0.0] * 384)), \
         patch("anthropic.AsyncAnthropic") as MockAnthropic:
        MockAnthropic.return_value.messages.create = AsyncMock(return_value=fake_msg)
        resp = await client.post("/knowledge/ask", json={"question": "How to stay fit?"})

    assert resp.status_code == 200
    assert resp.json()["answer"] == "Exercise every day!"


# ── GET /knowledge/pages ─────────────────────────────────────────────────────

async def test_list_knowledge_pages_empty(client, mock_conn):
    mock_conn.fetch.return_value = []

    resp = await client.get("/knowledge/pages")
    assert resp.status_code == 200
    assert resp.json() == []


async def test_list_knowledge_pages_returns_items(client, mock_conn):
    mock_conn.fetch.return_value = [{
        "id": PAGE_ID,
        "topic": "Fitness",
        "category_id": None,
        "generated_at": NOW,
        "updated_at": NOW,
        "reel_count": 5,
    }]

    resp = await client.get("/knowledge/pages")
    assert resp.status_code == 200
    data = resp.json()
    assert len(data) == 1
    assert data[0]["topic"] == "Fitness"
    assert data[0]["reel_count"] == 5


# ── POST /knowledge/pages/generate ───────────────────────────────────────────

async def test_generate_page_returns_202_and_job_id(client, mock_conn):
    mock_conn.fetch.return_value = []  # no chunks → no-content path

    with patch("services.rag.embed", AsyncMock(return_value=[0.0] * 384)), \
         patch("anthropic.AsyncAnthropic") as MockAnthropic:
        MockAnthropic.return_value.messages.create = AsyncMock(
            return_value=MagicMock(content=[MagicMock(text="Wiki content here.")])
        )
        mock_conn.fetchval.return_value = PAGE_ID
        resp = await client.post("/knowledge/pages/generate", json={"topic": "Fitness"})

    assert resp.status_code == 202
    assert "job_id" in resp.json()


# ── GET /knowledge/pages/generate/{job_id}/status ────────────────────────────

async def test_generation_status_not_found(client):
    resp = await client.get("/knowledge/pages/generate/nonexistent-id/status")
    assert resp.status_code == 404
