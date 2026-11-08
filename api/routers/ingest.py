"""
Ingest from the browser extension.

The extension reads the user's Instagram saved feed in their logged-in tab,
downloads the media itself and uploads it here — the backend never contacts
Instagram. Flow per sync page:
  1. POST /ingest/known  → which shortcodes are already in the library
  2. POST /ingest        → one multipart upload per new post

Web pages saved from the highlight card go to POST /ingest/page as text only.
"""
import hashlib
import logging
import re
import shutil
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import List

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile
from pydantic import ValidationError

from config import media_dir
from models import IngestMeta, IngestResponse, KnownRequest, KnownResponse, PageIngest
from rate_limit import limiter

logger = logging.getLogger(__name__)
router = APIRouter(tags=["ingest"])

_SHORTCODE_RE = re.compile(r"^[A-Za-z0-9_-]{5,64}$")
_MEDIA_EXTS = {".mp4", ".jpg", ".jpeg", ".png", ".webp"}


def _save(upload: UploadFile, path: Path) -> None:
    with path.open("wb") as out:
        shutil.copyfileobj(upload.file, out)


@router.post("/ingest/known", response_model=KnownResponse)
async def known(request: Request, body: KnownRequest):
    pool = request.app.state.db
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            "SELECT shortcode FROM reels WHERE shortcode = ANY($1::text[])", body.shortcodes
        )
    return KnownResponse(known=[r["shortcode"] for r in rows])


@router.post("/ingest", response_model=IngestResponse, status_code=202)
@limiter.limit("120/minute")
async def ingest(
    request: Request,
    meta: str = Form(...),
    thumbnail: UploadFile = File(...),
    files: List[UploadFile] = File(...),
):
    try:
        m = IngestMeta.model_validate_json(meta)
    except ValidationError as exc:
        raise HTTPException(422, f"Invalid meta: {exc.errors()[0]['msg']}")
    if not _SHORTCODE_RE.match(m.shortcode):
        raise HTTPException(422, "Invalid shortcode")
    exts = [Path(f.filename or "").suffix.lower() for f in files]
    if any(e not in _MEDIA_EXTS for e in exts):
        raise HTTPException(422, f"Media files must be one of {sorted(_MEDIA_EXTS)}")

    # Write files first, then insert the row — a crash mid-upload never leaves
    # a "known" reel without media.
    reel_id = uuid.uuid4()
    out_dir = media_dir(reel_id)
    out_dir.mkdir(parents=True, exist_ok=True)
    thumb_path = out_dir / "thumb.jpg"
    _save(thumbnail, thumb_path)
    for i, (f, ext) in enumerate(zip(files, exts)):
        _save(f, out_dir / f"{i:02d}{ext}")

    kind = "reel" if m.media_type == "reel" else "p"
    url = f"https://www.instagram.com/{kind}/{m.shortcode}/"
    taken_at = datetime.fromtimestamp(m.taken_at, timezone.utc) if m.taken_at else None

    pool = request.app.state.db
    async with pool.acquire() as conn:
        async with conn.transaction():
            inserted = await conn.fetchval(
                """INSERT INTO reels (id, shortcode, url, media_type, author, caption, taken_at, thumbnail_path, notes)
                   VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
                   ON CONFLICT (shortcode) DO NOTHING
                   RETURNING id""",
                reel_id, m.shortcode, url, m.media_type, m.author, m.caption, taken_at, str(thumb_path),
                m.note or None,
            )
            if inserted is None:
                shutil.rmtree(out_dir, ignore_errors=True)
                raise HTTPException(409, "Already in library")
            job_id = await conn.fetchval(
                "INSERT INTO jobs (reel_id) VALUES ($1) RETURNING id", reel_id
            )

    logger.info("Ingested %s (%s, %d file(s))", m.shortcode, m.media_type, len(files))
    return IngestResponse(job_id=job_id, reel_id=reel_id)


def page_key(kind: str, url: str, text: str) -> str:
    """Stands in for the shortcode so the UNIQUE constraint dedupes pages too.
    An article is one item per URL; quotes from the same page are distinct items."""
    basis = url if kind == "article" else f"{url}\n{text.strip()}"
    return f"{kind}_{hashlib.sha256(basis.encode()).hexdigest()[:24]}"


@router.post("/ingest/page", response_model=IngestResponse, status_code=202)
@limiter.limit("120/minute")
async def ingest_page(request: Request, body: PageIngest):
    if not body.url.startswith(("http://", "https://")):
        raise HTTPException(422, "url must be http(s)")
    # The pipeline categorises and embeds the caption, so the title goes in with the text.
    caption = "\n\n".join(t.strip() for t in (body.title, body.text) if t and t.strip())

    pool = request.app.state.db
    async with pool.acquire() as conn:
        async with conn.transaction():
            reel_id = await conn.fetchval(
                """INSERT INTO reels (shortcode, url, media_type, caption, notes)
                   VALUES ($1, $2, $3, $4, $5)
                   ON CONFLICT (shortcode) DO NOTHING
                   RETURNING id""",
                page_key(body.kind, body.url, body.text), body.url, body.kind, caption, body.note or None,
            )
            if reel_id is None:
                raise HTTPException(409, "Already in library")
            job_id = await conn.fetchval(
                "INSERT INTO jobs (reel_id) VALUES ($1) RETURNING id", reel_id
            )

    logger.info("Ingested %s %s", body.kind, body.url)
    return IngestResponse(job_id=job_id, reel_id=reel_id)
