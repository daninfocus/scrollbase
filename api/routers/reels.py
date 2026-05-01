import json
import logging
from pathlib import Path
from typing import Any, List
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import FileResponse

from models import JobResponse, ReelResponse, ReelUpdate

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/reels", tags=["reels"])


async def _fetch_tags(conn, reel_id: UUID) -> List[str]:
    rows = await conn.fetch(
        "SELECT t.name FROM tags t JOIN reel_tags rt ON t.id = rt.tag_id WHERE rt.reel_id = $1",
        reel_id,
    )
    return [r["name"] for r in rows]


def _parse_jsonb(value: Any) -> Any:
    return json.loads(value) if isinstance(value, str) else value


async def _row_to_reel(conn, row) -> ReelResponse:
    tags = await _fetch_tags(conn, row["id"])
    row_dict = dict(row)
    row_dict["entities"] = _parse_jsonb(row_dict.get("entities")) or []
    row_dict["recipe"] = _parse_jsonb(row_dict.get("recipe"))
    row_dict["metadata"] = _parse_jsonb(row_dict.get("metadata")) or {}
    return ReelResponse(**row_dict, tags=tags)


@router.get("", response_model=List[ReelResponse])
async def list_reels(
    request: Request,
    response: Response,
    skip: int = 0,
    limit: int = 20,
    source_type: str | None = None,
):
    pool = request.app.state.db
    async with pool.acquire() as conn:
        if source_type:
            total = await conn.fetchval(
                "SELECT COUNT(*) FROM reels WHERE source_type = $1", source_type
            )
            rows = await conn.fetch(
                "SELECT * FROM reels WHERE source_type = $1 ORDER BY created_at DESC LIMIT $2 OFFSET $3",
                source_type, limit, skip,
            )
        else:
            total = await conn.fetchval("SELECT COUNT(*) FROM reels")
            rows = await conn.fetch(
                "SELECT * FROM reels ORDER BY created_at DESC LIMIT $1 OFFSET $2",
                limit, skip,
            )
        results = [await _row_to_reel(conn, r) for r in rows]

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
    updates = body.model_dump(exclude_none=True)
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
    """Reset all pipeline outputs for a reel and queue it for reprocessing."""
    pool = request.app.state.db
    async with pool.acquire() as conn:
        exists = await conn.fetchval("SELECT 1 FROM reels WHERE id = $1", reel_id)
        if not exists:
            raise HTTPException(404, "Reel not found")

        # Clear all derived data so the pipeline reruns every step
        await conn.execute(
            """UPDATE reels SET
                   title = NULL, summary = NULL, transcript = NULL, ocr_text = NULL,
                   category_id = NULL, language = NULL, processed_at = NULL,
                   entities = NULL, recipe = NULL
               WHERE id = $1""",
            reel_id,
        )
        await conn.execute("DELETE FROM reel_embeddings WHERE reel_id = $1", reel_id)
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
    path = Path(row["thumbnail_path"])
    if not path.exists():
        raise HTTPException(404, "Thumbnail file missing from disk")
    return FileResponse(path, media_type="image/jpeg")
