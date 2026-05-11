from __future__ import annotations

import json
import logging
import uuid
from pathlib import Path

import asyncpg

from config import settings
from services import categoriser, chunker, downloader, embedder, enricher, extractor, ocr, transcriber
from services.ingesters import article, reddit, twitter, youtube
from services.url_router import detect_source_type

logger = logging.getLogger(__name__)

_VIDEO_EXTS = {".mp4", ".webm", ".mkv", ".avi", ".mov"}
_THUMB_EXTS = {".jpg", ".jpeg", ".png", ".webp"}
_VALID_CATEGORIES = {
    "Cooking", "Woodworking", "Wildlife", "Language",
    "Tech", "Fitness", "Music", "Other",
}


async def _set_job_status(
    pool: asyncpg.Pool, job_id: uuid.UUID, status: str, error: str | None = None
) -> None:
    async with pool.acquire() as conn:
        await conn.execute(
            "UPDATE jobs SET status=$2, error=$3, updated_at=NOW() WHERE id=$1",
            job_id, status, error,
        )


# ── Shared: categorise + tag + embed + chunk ──────────────────────────────────

async def _categorise_and_save(
    reel_uuid: uuid.UUID,
    body_text: str,
    url: str,
    ocr_text: str,
    pool: asyncpg.Pool,
) -> dict:
    meta = await categoriser.categorise(body_text, ocr_text, url, settings.anthropic_api_key)
    category = meta.get("category", "Other")
    if category not in _VALID_CATEGORIES:
        category = "Other"

    entities = meta.get("entities", [])
    recipe = meta.get("recipe")

    async with pool.acquire() as conn:
        category_id = await conn.fetchval(
            "SELECT id FROM categories WHERE name = $1", category
        )
        await conn.execute(
            """UPDATE reels SET
                   title = COALESCE($2, title), summary = $3, language = $4,
                   category_id = $5, entities = $6::jsonb, recipe = $7::jsonb
               WHERE id = $1""",
            reel_uuid,
            meta.get("title"), meta.get("summary"), meta.get("language"),
            category_id,
            json.dumps(entities),
            json.dumps(recipe) if recipe is not None else None,
        )
        for tag_name in meta.get("tags", []):
            tag_id = await conn.fetchval(
                """INSERT INTO tags (name) VALUES ($1)
                   ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id""",
                tag_name.lower().strip(),
            )
            await conn.execute(
                "INSERT INTO reel_tags (reel_id, tag_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
                reel_uuid, tag_id,
            )
    return meta


async def _embed_and_chunk(
    reel_uuid: uuid.UUID,
    body_text: str,
    title: str,
    summary: str,
    pool: asyncpg.Pool,
) -> None:
    embed_text = f"{title} {summary} {body_text[:500]}"
    vector = await embedder.embed(embed_text)
    vec_str = "[" + ",".join(str(x) for x in vector) + "]"
    async with pool.acquire() as conn:
        await conn.execute(
            """INSERT INTO reel_embeddings (reel_id, embedding) VALUES ($1, $2::vector)
               ON CONFLICT (reel_id) DO UPDATE SET embedding = EXCLUDED.embedding""",
            reel_uuid, vec_str,
        )
    await chunker.chunk_reel(str(reel_uuid), body_text, pool, title=title, summary=summary)


# ── Non-reel content pipeline ─────────────────────────────────────────────────

async def _content_pipeline(
    reel_id: str,
    reel_uuid: uuid.UUID,
    job_id: str,
    url: str,
    source_type: str,
    pool: asyncpg.Pool,
) -> None:
    # Read any pre-stored metadata (e.g. transcription_mode for YouTube)
    async with pool.acquire() as conn:
        meta_raw = await conn.fetchval("SELECT metadata FROM reels WHERE id = $1", reel_uuid)
    stored_meta = json.loads(meta_raw) if meta_raw else {}

    logger.info("[job:%s] Ingesting %s as %s", job_id, url, source_type)

    if stored_meta.get("direct_ingest"):
        bt = stored_meta["body_text"]
        data = {
            "body_text": bt,
            "title": stored_meta.get("title") or "",
            "author": stored_meta.get("author") or "",
            "published_at": None,
            "thumbnail_path": None,
            "word_count": len(bt.split()),
            "metadata": {},
        }
        logger.info("[job:%s] Direct ingest — skipping scraper (%d words)", job_id, data["word_count"])
    elif stored_meta.get("content_ingest"):
        reel_dir = Path(settings.data_dir) / "videos" / reel_id
        body_text = stored_meta.get("body_text") or ""

        for ext in ("webm", "wav", "mp3"):
            audio_path = reel_dir / f"audio.{ext}"
            if audio_path.exists():
                logger.info("[job:%s] Transcribing extension audio (%s)", job_id, audio_path.name)
                transcript = await transcriber.transcribe_audio(audio_path)
                if transcript:
                    body_text = (body_text + "\n\n" + transcript).strip() if body_text else transcript
                audio_path.unlink(missing_ok=True)
                break

        thumb_path = None
        if stored_meta.get("thumbnail_url"):
            try:
                import httpx
                reel_dir.mkdir(parents=True, exist_ok=True)
                thumb_file = reel_dir / "thumb.jpg"
                async with httpx.AsyncClient(timeout=10) as client:
                    resp = await client.get(stored_meta["thumbnail_url"])
                if resp.status_code == 200:
                    thumb_file.write_bytes(resp.content)
                    thumb_path = thumb_file
                    logger.info("[job:%s] Saved thumbnail (%d bytes)", job_id, len(resp.content))
            except Exception as exc:
                logger.warning("[job:%s] Thumbnail download failed: %s", job_id, exc)

        data = {
            "body_text": body_text,
            "title": stored_meta.get("title") or "",
            "author": stored_meta.get("author") or "",
            "published_at": None,
            "thumbnail_path": str(thumb_path) if thumb_path else None,
            "word_count": len(body_text.split()),
            "metadata": {},
        }
        logger.info("[job:%s] Content ingest — %d words", job_id, data["word_count"])
    elif source_type == "youtube":
        t_mode = stored_meta.get("transcription_mode", "auto")
        data = await youtube.ingest(url, reel_id, t_mode)
    elif source_type == "article":
        data = await article.ingest(url, reel_id)
    elif source_type == "tweet_thread":
        data = await twitter.ingest(url, reel_id)
    elif source_type == "reddit":
        data = await reddit.ingest(url, reel_id)
    else:
        raise ValueError(f"Unknown source_type: {source_type}")

    body_text = data["body_text"]

    async with pool.acquire() as conn:
        await conn.execute(
            """UPDATE reels SET
                   source_type = $2, title = $3, author = $4, published_at = $5,
                   word_count = $6, thumbnail_path = $7,
                   metadata = $8::jsonb, transcript = $9, processed_at = NOW()
               WHERE id = $1""",
            reel_uuid, source_type,
            data.get("title"), data.get("author"), data.get("published_at"),
            data.get("word_count"), data.get("thumbnail_path"),
            json.dumps(data.get("metadata", {})),
            body_text,
        )

    meta = await _categorise_and_save(reel_uuid, body_text, url, "", pool)
    await enricher.enrich(reel_uuid, meta.get("entities", []), pool)
    await _embed_and_chunk(
        reel_uuid, body_text,
        meta.get("title") or data.get("title") or "",
        meta.get("summary") or "",
        pool,
    )
    logger.info("[job:%s] Content pipeline complete (%d words)", job_id, data.get("word_count", 0))


# ── Reel pipeline (existing logic, unchanged) ─────────────────────────────────

async def _reel_pipeline(
    reel_id: str,
    reel_uuid: uuid.UUID,
    job_id: str,
    url: str,
    pool: asyncpg.Pool,
    source_type: str = "reel",
) -> None:
    output_dir = Path(settings.data_dir) / "videos" / reel_id
    frames_dir = output_dir / "frames"
    output_dir.mkdir(parents=True, exist_ok=True)

    async with pool.acquire() as conn:
        state = await conn.fetchrow(
            """SELECT ocr_text, transcript, title, summary, language,
                      video_path, thumbnail_path, entities, recipe
               FROM reels WHERE id = $1""",
            reel_uuid,
        )
        has_embedding = (
            await conn.fetchval(
                "SELECT 1 FROM reel_embeddings WHERE reel_id = $1", reel_uuid
            )
        ) is not None

    # ── 1. Download ───────────────────────────────────────────────────────────
    video_path = (
        next((f for f in output_dir.iterdir() if f.suffix in _VIDEO_EXTS), None)
        if output_dir.exists() else None
    )
    thumb_path = (
        next((f for f in output_dir.iterdir() if f.suffix in _THUMB_EXTS), None)
        if output_dir.exists() else None
    )

    if video_path is None:
        logger.info("[job:%s] Downloading", job_id)
        cookies = settings.tiktok_cookies if source_type == "tiktok" else settings.instagram_cookies
        video_path, thumb_path, canonical_url = await downloader.download(
            url, output_dir, cookies
        )
        if canonical_url != url:
            async with pool.acquire() as conn:
                await conn.execute(
                    "UPDATE reels SET url = $2 WHERE id = $1", reel_uuid, canonical_url
                )
    else:
        canonical_url = url
        logger.info("[job:%s] Skipping download (video on disk)", job_id)

    # ── 2. Extract frames ─────────────────────────────────────────────────────
    existing_frames = sorted(frames_dir.glob("frame_*.jpg")) if frames_dir.exists() else []
    if existing_frames:
        frame_paths = existing_frames
        logger.info("[job:%s] Skipping frame extraction (%d on disk)", job_id, len(frame_paths))
    else:
        logger.info("[job:%s] Extracting frames", job_id)
        frame_paths = await extractor.extract_frames(video_path, frames_dir)

    duration = await extractor.get_duration(video_path)

    # ── 3. OCR ────────────────────────────────────────────────────────────────
    if state["ocr_text"] is not None:
        ocr_text = state["ocr_text"]
        logger.info("[job:%s] Skipping OCR (already in DB)", job_id)
    else:
        logger.info("[job:%s] Running OCR", job_id)
        ocr_text = await ocr.extract_text(frame_paths)
        async with pool.acquire() as conn:
            await conn.execute(
                "UPDATE reels SET ocr_text = $2 WHERE id = $1", reel_uuid, ocr_text
            )

    # ── 4. Transcribe ─────────────────────────────────────────────────────────
    if state["transcript"] is not None:
        transcript = state["transcript"]
        logger.info("[job:%s] Skipping transcription (already in DB)", job_id)
    else:
        logger.info("[job:%s] Transcribing", job_id)
        transcript = await transcriber.transcribe(video_path)
        async with pool.acquire() as conn:
            await conn.execute(
                """UPDATE reels SET transcript = $2, duration_seconds = $3,
                                   video_path = $4, thumbnail_path = $5
                   WHERE id = $1""",
                reel_uuid, transcript, duration,
                str(video_path), str(thumb_path) if thumb_path else None,
            )

    # ── 5. Categorise ─────────────────────────────────────────────────────────
    if state["title"] is not None:
        meta = {
            "title": state["title"], "summary": state["summary"],
            "language": state["language"],
            "entities": state["entities"] or [], "recipe": state["recipe"],
        }
        logger.info("[job:%s] Skipping categorisation (already in DB)", job_id)
    else:
        logger.info("[job:%s] Categorising", job_id)
        meta = await _categorise_and_save(reel_uuid, transcript, url, ocr_text, pool)
        await enricher.enrich(reel_uuid, meta.get("entities", []), pool)
        async with pool.acquire() as conn:
            await conn.execute(
                """UPDATE reels SET duration_seconds = $2, video_path = $3, thumbnail_path = $4
                   WHERE id = $1""",
                reel_uuid, duration,
                str(video_path), str(thumb_path) if thumb_path else None,
            )

    # ── 6. Embed ──────────────────────────────────────────────────────────────
    if not has_embedding:
        logger.info("[job:%s] Embedding", job_id)
        await _embed_and_chunk(
            reel_uuid, transcript,
            meta.get("title") or "", meta.get("summary") or "",
            pool,
        )
    else:
        logger.info("[job:%s] Skipping embedding (already in DB)", job_id)
        # Still chunk if not yet chunked
        async with pool.acquire() as conn:
            has_chunks = await conn.fetchval(
                "SELECT 1 FROM reel_chunks WHERE reel_id = $1", reel_uuid
            )
        if not has_chunks:
            await chunker.chunk_reel(str(reel_uuid), transcript, pool)

    # ── 7. Finalise ───────────────────────────────────────────────────────────
    async with pool.acquire() as conn:
        await conn.execute(
            "UPDATE reels SET processed_at = NOW(), video_path = NULL WHERE id = $1",
            reel_uuid,
        )

    for path in [video_path, video_path.with_suffix(".wav") if video_path else None]:
        if path and path.exists():
            path.unlink()
            logger.info("[job:%s] Deleted %s", job_id, path.name)


# ── Entry point (called by worker) ───────────────────────────────────────────

async def run_pipeline(
    reel_id: str, job_id: str, url: str, pool: asyncpg.Pool
) -> None:
    reel_uuid = uuid.UUID(reel_id)
    job_uuid = uuid.UUID(job_id)
    source_type = detect_source_type(url)

    logger.info("[job:%s] Pipeline starting for %s (type=%s)", job_id, url, source_type)
    await _set_job_status(pool, job_uuid, "processing")

    # If the extension pre-sent content (with or without audio), always use the
    # content pipeline — never attempt to download/scrape the URL.
    async with pool.acquire() as conn:
        meta_raw = await conn.fetchval("SELECT metadata FROM reels WHERE id = $1", reel_uuid)
    stored_meta = json.loads(meta_raw) if meta_raw else {}
    is_extension_ingest = stored_meta.get("content_ingest") or stored_meta.get("direct_ingest")

    try:
        if is_extension_ingest:
            await _content_pipeline(reel_id, reel_uuid, job_id, url, source_type, pool)
        elif source_type in ("reel", "tiktok"):
            await _reel_pipeline(reel_id, reel_uuid, job_id, url, pool, source_type=source_type)
        else:
            await _content_pipeline(reel_id, reel_uuid, job_id, url, source_type, pool)

        await _set_job_status(pool, job_uuid, "done")
        logger.info("[job:%s] Pipeline complete", job_id)

    except Exception as exc:
        logger.exception("[job:%s] Pipeline failed: %s", job_id, exc)
        await _set_job_status(pool, job_uuid, "failed", str(exc))
