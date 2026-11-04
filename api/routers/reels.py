from __future__ import annotations

import logging
from pathlib import Path
from typing import Dict, List
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import FileResponse

from config import settings
from models import JobResponse, ReelResponse, ReelUpdate

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/reels", tags=["reels"])

# Explicit whitelist prevents column-name injection if new fields are ever added
# to ReelUpdate without a corresponding review of this endpoint.
_UPDATABLE_COLS: frozenset[str] = frozenset({"title", "summary", "category_id", "notes"})


async def fetch_tags_batch(conn, reel_ids: List[UUID]) -> Dict[UUID, List[str]]:
    """Load tags for multiple reels in a single query."""
    if not reel_ids:
        return {}
    rows = await conn.fetch(
        "SELECT rt.reel_id, t.name FROM tags t JOIN reel_tags rt ON t.id = rt.tag_id WHERE rt.reel_id = ANY($1)",
        reel_ids,
    )
    result: Dict[UUID, List[str]] = {rid: [] for rid in reel_ids}
    for row in rows:
        result[row["reel_id"]].append(row["name"])
    return result


def build_reel(row, tags: List[str]) -> ReelResponse:
    return ReelResponse(**{**dict(row), "entities": row["entities"] or []}, tags=tags)


async def _row_to_reel(conn, row) -> ReelResponse:
    tags = await fetch_tags_batch(conn, [row["id"]])
    return build_reel(row, tags[row["id"]])


@router.get("", response_model=List[ReelResponse])
async def list_reels(
    request: Request,
    response: Response,
    skip: int = 0,
    limit: int = 20,
    media_type: str | None = None,
):
    pool = request.app.state.db
    async with pool.acquire() as conn:
        total = await conn.fetchval(
            "SELECT COUNT(*) FROM reels WHERE $1::text IS NULL OR media_type = $1", media_type
        )
        rows = await conn.fetch(
            """SELECT * FROM reels WHERE $1::text IS NULL OR media_type = $1
               ORDER BY processed_at IS NULL, processed_at DESC, created_at DESC
               LIMIT $2 OFFSET $3""",
            media_type, limit, skip,
        )
        tags_map = await fetch_tags_batch(conn, [r["id"] for r in rows])
        results = [build_reel(r, tags_map.get(r["id"], [])) for r in rows]

    response.headers["X-Total-Count"] = str(total)
    return results


@router.get("/{reel_id}", response_model=ReelResponse)
async def get_reel(reel_id: UUID, request: Request):
    pool = request.app.state.db
    async with pool.acquire() as conn:
        row = await conn.fetchrow("SELECT * FROM reels WHERE id = $1", reel_id)
        if not row:
            raise HTTPException(404, "Reel not found")
        return await _row_to_reel(conn, row)


@router.patch("/{reel_id}", response_model=ReelResponse)
async def update_reel(reel_id: UUID, body: ReelUpdate, request: Request):
    updates = {k: v for k, v in body.model_dump(exclude_none=True).items() if k in _UPDATABLE_COLS}
    if not updates:
        raise HTTPException(400, "Nothing to update")

    keys = list(updates.keys())
    set_clause = ", ".join(f"{k} = ${i + 2}" for i, k in enumerate(keys))
    values = [reel_id] + [updates[k] for k in keys]

    pool = request.app.state.db
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            f"UPDATE reels SET {set_clause} WHERE id = $1 RETURNING *", *values
        )
        if not row:
            raise HTTPException(404, "Reel not found")
        return await _row_to_reel(conn, row)


@router.delete("/{reel_id}", status_code=204)
async def delete_reel(reel_id: UUID, request: Request):
    pool = request.app.state.db
    async with pool.acquire() as conn:
        result = await conn.execute("DELETE FROM reels WHERE id = $1", reel_id)
    if result == "DELETE 0":
        raise HTTPException(404, "Reel not found")


@router.post("/{reel_id}/reprocess", response_model=JobResponse, status_code=202)
async def reprocess(reel_id: UUID, request: Request):
    """Re-run categorisation + embedding. Transcript and OCR are kept: the media
    files are deleted after the first run, so they can't be regenerated."""
    pool = request.app.state.db
    async with pool.acquire() as conn:
        exists = await conn.fetchval("SELECT 1 FROM reels WHERE id = $1", reel_id)
        if not exists:
            raise HTTPException(404, "Reel not found")

        await conn.execute(
            """UPDATE reels SET
                   title = NULL, summary = NULL, category_id = NULL, language = NULL,
                   processed_at = NULL, entities = NULL, recipe = NULL, guide = NULL
               WHERE id = $1""",
            reel_id,
        )
        await conn.execute("DELETE FROM reel_tags WHERE reel_id = $1", reel_id)

        job_id = await conn.fetchval(
            "INSERT INTO jobs (reel_id) VALUES ($1) RETURNING id", reel_id
        )
        row = await conn.fetchrow("SELECT * FROM jobs WHERE id = $1", job_id)

    logger.info("Reprocess queued: job %s for reel %s", job_id, reel_id)
    return JobResponse(**dict(row))


@router.get("/{reel_id}/thumbnail")
async def get_thumbnail(reel_id: UUID, request: Request):
    pool = request.app.state.db
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            "SELECT thumbnail_path FROM reels WHERE id = $1", reel_id
        )
    if not row:
        raise HTTPException(404, "Reel not found")
    if not row["thumbnail_path"]:
        raise HTTPException(404, "Thumbnail not yet available")
    path = Path(row["thumbnail_path"]).resolve()
    if not path.is_relative_to(Path(settings.data_dir).resolve()):
        raise HTTPException(403, "Invalid thumbnail path")
    if not path.exists():
        raise HTTPException(404, "Thumbnail file missing from disk")
    return FileResponse(path, media_type="image/jpeg")
