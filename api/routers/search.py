import logging
from typing import List

from fastapi import APIRouter, Query, Request

from models import ReelResponse
from routers.reels import build_reel, fetch_tags_batch

logger = logging.getLogger(__name__)
router = APIRouter(tags=["search"])

_KEYWORD_SQL = """
SELECT DISTINCT r.*
FROM reels r
WHERE
    r.title      ILIKE '%' || $1 || '%' OR
    r.summary    ILIKE '%' || $1 || '%' OR
    r.caption    ILIKE '%' || $1 || '%' OR
    r.author     ILIKE '%' || $1 || '%' OR
    r.transcript ILIKE '%' || $1 || '%' OR
    r.ocr_text   ILIKE '%' || $1 || '%' OR
    EXISTS (
        SELECT 1 FROM reel_tags rt
        JOIN tags t ON t.id = rt.tag_id
        WHERE rt.reel_id = r.id AND t.name ILIKE '%' || $1 || '%'
    )
LIMIT $2
"""

# A reel ranks by its best-matching chunk.
_SEMANTIC_SQL = """
SELECT r.*
FROM reels r
JOIN (
    SELECT reel_id, MIN(embedding <=> $1::vector) AS distance
    FROM reel_chunks
    WHERE embedding IS NOT NULL
    GROUP BY reel_id
) best ON best.reel_id = r.id
ORDER BY best.distance
LIMIT $2
"""


@router.get("/search", response_model=List[ReelResponse])
async def search(
    request: Request,
    q: str = Query(..., min_length=1),
    limit: int = Query(20, le=100),
    semantic: bool = Query(True),
):
    pool = request.app.state.db
    seen: dict = {}

    async with pool.acquire() as conn:
        # Keyword search — ILIKE, works in any language
        for row in await conn.fetch(_KEYWORD_SQL, q, limit):
            seen[row["id"]] = row

        # Semantic search — always runs alongside keyword results
        if semantic:
            try:
                from services.embedder import embed

                embedding = await embed(q)
                vec_str = "[" + ",".join(str(x) for x in embedding) + "]"
                for row in await conn.fetch(_SEMANTIC_SQL, vec_str, limit):
                    seen.setdefault(row["id"], row)
            except Exception as exc:
                logger.error("Semantic search failed: %s", exc)

        rows = list(seen.values())[:limit]
        tags_map = await fetch_tags_batch(conn, [r["id"] for r in rows])

    return [build_reel(r, tags_map.get(r["id"], [])) for r in rows]
