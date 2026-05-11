import base64
import json
import logging
import re
from pathlib import Path
from urllib.parse import urlparse
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request

from config import settings
from models import BatchIngestRequest, BatchIngestResponse, ContentIngestRequest, DirectIngestRequest, IngestRequest, IngestResponse
from rate_limit import limiter
from services.url_router import detect_source_type, fetch_url_preview

logger = logging.getLogger(__name__)
router = APIRouter(tags=["ingest"])

_IG_RE = re.compile(r"https?://(?:www\.)?instagram\.com/(reel|p)/([A-Za-z0-9_-]+)")


def _normalize_url(url: str) -> str:
    """Strip tracking query params from Instagram URLs; leave other URLs untouched."""
    m = _IG_RE.match(url)
    if m:
        return f"https://www.instagram.com/{m.group(1)}/{m.group(2)}/"
    return url


def _validate_url(url: str) -> None:
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise HTTPException(422, "URL must start with http:// or https://")
    if not parsed.netloc:
        raise HTTPException(422, "Invalid URL")


async def _queue_url(url: str, pool, source_type: str = "reel", initial_meta: dict | None = None) -> UUID:
    async with pool.acquire() as conn:
        reel_id = await conn.fetchval(
            """
            INSERT INTO reels (url, source_type, metadata) VALUES ($1, $2, $3::jsonb)
            ON CONFLICT (url) DO UPDATE SET url = EXCLUDED.url
            RETURNING id
            """,
            url, source_type, json.dumps(initial_meta or {}),
        )
        # Single atomic statement: return existing active job or insert a new one.
        # Prevents duplicate jobs from concurrent requests for the same URL.
        return await conn.fetchval(
            """
            WITH existing AS (
                SELECT id FROM jobs
                WHERE reel_id = $1 AND status IN ('pending', 'processing')
                ORDER BY created_at DESC LIMIT 1
            ),
            inserted AS (
                INSERT INTO jobs (reel_id)
                SELECT $1 WHERE NOT EXISTS (SELECT 1 FROM existing)
                RETURNING id
            )
            SELECT COALESCE((SELECT id FROM existing), (SELECT id FROM inserted))
            """,
            reel_id,
        )


@router.get("/detect")
async def detect(url: str):
    """Quick metadata preview for the add-content dialog."""
    return await fetch_url_preview(url)


@router.post("/ingest", response_model=IngestResponse, status_code=202)
@limiter.limit("30/minute")
async def ingest(request: Request, body: IngestRequest):
    _validate_url(body.url)
    url = _normalize_url(body.url)
    source_type = detect_source_type(url)
    initial_meta: dict = {}
    if source_type == "youtube" and getattr(body, "transcription_mode", None):
        initial_meta["transcription_mode"] = body.transcription_mode
    job_id = await _queue_url(url, request.app.state.db, source_type, initial_meta)
    logger.info("Queued job %s for %s (type=%s)", job_id, url, source_type)
    return IngestResponse(job_id=job_id)


@router.post("/ingest/direct", response_model=IngestResponse, status_code=202)
@limiter.limit("30/minute")
async def ingest_direct(request: Request, body: DirectIngestRequest):
    """Accept pre-extracted content from the browser extension — skips the scraper."""
    if not body.body_text.strip():
        raise HTTPException(422, "body_text is required")
    pool = request.app.state.db
    meta = {
        "direct_ingest": True,
        "body_text": body.body_text,
        "title": body.title,
        "author": body.author,
    }
    async with pool.acquire() as conn:
        reel_id = await conn.fetchval(
            """
            INSERT INTO reels (url, source_type, metadata)
            VALUES ($1, $2, $3::jsonb)
            ON CONFLICT (url) DO UPDATE SET
                source_type = EXCLUDED.source_type,
                metadata    = EXCLUDED.metadata,
                processed_at = NULL
            RETURNING id
            """,
            body.url, body.source_type, json.dumps(meta),
        )
        job_id = await conn.fetchval(
            "INSERT INTO jobs (reel_id) VALUES ($1) RETURNING id", reel_id
        )
    logger.info("Direct ingest queued: %s (%s)", body.url, body.source_type)
    return IngestResponse(job_id=job_id)


@router.post("/ingest/content", response_model=IngestResponse, status_code=202)
@limiter.limit("30/minute")
async def ingest_content(request: Request, body: ContentIngestRequest):
    """Accept pre-extracted content from the browser extension, with optional audio."""
    _validate_url(body.url)
    pool = request.app.state.db

    async with pool.acquire() as conn:
        reel_id = await conn.fetchval(
            """
            INSERT INTO reels (url, source_type, metadata)
            VALUES ($1, $2, $3::jsonb)
            ON CONFLICT (url) DO UPDATE SET
                source_type = EXCLUDED.source_type,
                metadata    = EXCLUDED.metadata,
                processed_at = NULL
            RETURNING id
            """,
            body.url,
            body.source_type,
            json.dumps({
                "content_ingest": True,
                "body_text": body.body_text or "",
                "title": body.title,
                "author": body.author,
                "thumbnail_url": body.thumbnail_url,
                **body.metadata,
            }),
        )

    if body.audio_base64:
        try:
            audio_bytes = base64.b64decode(body.audio_base64)
            output_dir = Path(settings.data_dir) / "videos" / str(reel_id)
            output_dir.mkdir(parents=True, exist_ok=True)
            audio_path = output_dir / f"audio.{body.audio_format}"
            audio_path.write_bytes(audio_bytes)
            logger.info("Saved %d bytes audio for reel %s", len(audio_bytes), reel_id)
        except Exception as exc:
            logger.error("Failed to save audio for reel %s: %s", reel_id, exc)

    async with pool.acquire() as conn:
        job_id = await conn.fetchval(
            "INSERT INTO jobs (reel_id) VALUES ($1) RETURNING id", reel_id
        )

    logger.info("Content ingest queued: %s (%s)", body.url, body.source_type)
    return IngestResponse(job_id=job_id)


@router.post("/ingest/batch", response_model=BatchIngestResponse, status_code=202)
@limiter.limit("10/minute")
async def batch_ingest(request: Request, body: BatchIngestRequest):
    pool = request.app.state.db
    job_ids: list[UUID] = []
    skipped = 0

    for url in body.urls:
        url = _normalize_url(url.strip())
        if not url:
            continue
        try:
            _validate_url(url)
            source_type = detect_source_type(url)
            job_id = await _queue_url(url, pool, source_type)
            job_ids.append(job_id)
        except HTTPException:
            skipped += 1
            logger.warning("Skipped invalid URL: %s", url)

    logger.info("Batch ingest: queued %d, skipped %d", len(job_ids), skipped)
    return BatchIngestResponse(queued=len(job_ids), skipped=skipped, job_ids=job_ids)
