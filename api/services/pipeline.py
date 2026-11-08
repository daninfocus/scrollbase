"""
Processing pipeline for one uploaded Instagram post or saved web page.

Media arrives already on disk (see routers/ingest.py), so the steps are:
  OCR (video frames + images) → transcribe videos → categorise → chunk/embed → clean up.

Each step stores its output on the reel row and is skipped when that output
already exists, so a job restarted after a worker crash resumes where it stopped.
"""
from __future__ import annotations

import logging
import shutil
import uuid

import asyncpg

from config import media_dir, settings
from services import categoriser, chunker, enricher, extractor, ocr, transcriber

logger = logging.getLogger(__name__)

_IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp"}
_TEXT_ONLY_TYPES = {"article", "quote"}  # from POST /ingest/page


async def _set_job_status(
    pool: asyncpg.Pool, job_id: uuid.UUID, status: str, error: str | None = None
) -> None:
    async with pool.acquire() as conn:
        await conn.execute(
            "UPDATE jobs SET status=$2, error=$3, updated_at=NOW() WHERE id=$1",
            job_id, status, error,
        )


def index_text(caption: str | None, transcript: str | None, ocr_text: str | None) -> str:
    """Text that gets chunked and embedded. Caption is included so silent reels
    and photos with no on-screen text are still searchable."""
    return "\n\n".join(t.strip() for t in (caption, transcript, ocr_text) if t and t.strip())


async def _categorise_and_save(reel: asyncpg.Record, transcript: str, ocr_text: str, pool) -> dict:
    meta = await categoriser.categorise(
        reel["caption"] or "", transcript, ocr_text, settings.anthropic_api_key
    )
    async with pool.acquire() as conn:
        category_id = await conn.fetchval(
            "SELECT id FROM categories WHERE name = $1", meta.get("category")
        ) or await conn.fetchval("SELECT id FROM categories WHERE name = 'Other'")
        await conn.execute(
            """UPDATE reels SET title = $2, summary = $3, language = $4,
                   category_id = $5, entities = $6, recipe = $7, guide = $8
               WHERE id = $1""",
            reel["id"], meta.get("title"), meta.get("summary"), meta.get("language"),
            category_id, meta.get("entities", []), meta.get("recipe"), meta.get("guide"),
        )
        for tag_name in meta.get("tags", []):
            tag_id = await conn.fetchval(
                """INSERT INTO tags (name) VALUES ($1)
                   ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id""",
                tag_name.lower().strip(),
            )
            await conn.execute(
                "INSERT INTO reel_tags (reel_id, tag_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
                reel["id"], tag_id,
            )
    await enricher.enrich(reel["id"], meta.get("entities", []), pool)
    return meta


async def _process(reel_uuid: uuid.UUID, job_id: str, pool: asyncpg.Pool) -> None:
    async with pool.acquire() as conn:
        reel = await conn.fetchrow("SELECT * FROM reels WHERE id = $1", reel_uuid)

    folder = media_dir(reel_uuid)
    files = sorted(f for f in folder.iterdir() if f.is_file() and f.stem != "thumb") if folder.exists() else []
    videos = [f for f in files if f.suffix == ".mp4"]
    images = [f for f in files if f.suffix in _IMAGE_EXTS]

    # ── 1. OCR ────────────────────────────────────────────────────────────────
    ocr_text = reel["ocr_text"]
    if ocr_text is None and reel["media_type"] in _TEXT_ONLY_TYPES:
        ocr_text = ""  # saved web pages arrive as text, with no media to read
    if ocr_text is None:
        if not files:
            raise RuntimeError(f"No media on disk for {reel['shortcode']} — re-sync to upload it again")
        logger.info("[job:%s] OCR on %d video(s), %d image(s)", job_id, len(videos), len(images))
        frames = list(images)
        for i, video in enumerate(videos):
            frames += await extractor.extract_frames(video, folder / f"frames_{i:02d}")
        ocr_text = await ocr.extract_text(frames)
        async with pool.acquire() as conn:
            await conn.execute("UPDATE reels SET ocr_text = $2 WHERE id = $1", reel_uuid, ocr_text)

    # ── 2. Transcribe ─────────────────────────────────────────────────────────
    transcript = reel["transcript"]
    if transcript is None:
        logger.info("[job:%s] Transcribing %d video(s)", job_id, len(videos))
        parts = [await transcriber.transcribe(v) for v in videos if await extractor.has_audio(v)]
        transcript = "\n\n".join(p for p in parts if p)
        duration = sum([await extractor.get_duration(v) for v in videos]) or None
        async with pool.acquire() as conn:
            await conn.execute(
                "UPDATE reels SET transcript = $2, duration_seconds = $3 WHERE id = $1",
                reel_uuid, transcript, duration,
            )

    # ── 3. Categorise ─────────────────────────────────────────────────────────
    if reel["title"] is None:
        logger.info("[job:%s] Categorising", job_id)
        meta = await _categorise_and_save(reel, transcript, ocr_text, pool)
        title, summary = meta.get("title") or "", meta.get("summary") or ""
    else:
        title, summary = reel["title"], reel["summary"] or ""

    # ── 4. Chunk + embed (idempotent: replaces existing chunks) ───────────────
    logger.info("[job:%s] Embedding", job_id)
    await chunker.chunk_reel(
        str(reel_uuid), index_text(reel["caption"], transcript, ocr_text), pool,
        title=title, summary=summary,
    )

    # ── 5. Finalise: keep only the thumbnail ──────────────────────────────────
    async with pool.acquire() as conn:
        await conn.execute("UPDATE reels SET processed_at = NOW() WHERE id = $1", reel_uuid)
    for f in folder.iterdir() if folder.exists() else []:
        if f.name != "thumb.jpg":
            shutil.rmtree(f) if f.is_dir() else f.unlink()


# ── Entry point (called by worker) ───────────────────────────────────────────

async def run_pipeline(reel_id: str, job_id: str, pool: asyncpg.Pool) -> None:
    job_uuid = uuid.UUID(job_id)
    logger.info("[job:%s] Pipeline starting for reel %s", job_id, reel_id)
    await _set_job_status(pool, job_uuid, "processing")
    try:
        await _process(uuid.UUID(reel_id), job_id, pool)
        await _set_job_status(pool, job_uuid, "done")
        logger.info("[job:%s] Pipeline complete", job_id)
    except Exception as exc:
        logger.exception("[job:%s] Pipeline failed: %s", job_id, exc)
        await _set_job_status(pool, job_uuid, "failed", str(exc))
