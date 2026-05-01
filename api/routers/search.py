import json
import logging
from typing import Any, List

from fastapi import APIRouter, Query, Request

from models import ReelResponse

logger = logging.getLogger(__name__)
router = APIRouter(tags=["search"])

_KEYWORD_SQL = """
SELECT DISTINCT r.*
FROM reels r
WHERE
    r.title    ILIKE '%' || $1 || '%' OR
    r.summary  ILIKE '%' || $1 || '%' OR
    r.transcript ILIKE '%' || $1 || '%' OR
    r.ocr_text ILIKE '%' || $1 || '%' OR
    EXISTS (
        SELECT 1 FROM reel_tags rt
        JOIN tags t ON t.id = rt.tag_id
        WHERE rt.reel_id = r.id AND t.name ILIKE '%' || $1 || '%'
    )
LIMIT $2
"""

_SEMANTIC_SQL = """
SELECT r.*
FROM reels r
JOIN reel_embeddings re ON r.id = re.reel_id
ORDER BY re.embedding <-> $1::vector
LIMIT $2
"""


def _parse_jsonb(value: Any) -> Any:
    return json.loads(value) if isinstance(value, str) else value


async def _fetch_tags(conn, reel_id) -> List[str]:
    rows = await conn.fetch(
        "SELECT t.name FROM tags t JOIN reel_tags rt ON t.id = rt.tag_id WHERE rt.reel_id = $1",
        reel_id,
    )
    return [r["name"] for r in rows]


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
        rows = await conn.fetch(_KEYWORD_SQL, q, limit)
        for row in rows:
            seen[str(row["id"])] = dict(row)

        # Semantic search — always runs alongside keyword results
        if semantic:
            try:
                from services.embedder import embed

                embedding = await embed(q)
                vec_str = "[" + ",".join(str(x) for x in embedding) + "]"
                sem_rows = await conn.fetch(_SEMANTIC_SQL, vec_str, limit)
                for row in sem_rows:
                    rid = str(row["id"])
                    if rid not in seen:
                        seen[rid] = dict(row)
            except Exception as exc:
                logger.error("Semantic search failed: %s", exc)

        results = []
        for reel_dict in list(seen.values())[:limit]:
            tags = await _fetch_tags(conn, reel_dict["id"])
            reel_dict["entities"] = _parse_jsonb(reel_dict.get("entities")) or []
            reel_dict["recipe"] = _parse_jsonb(reel_dict.get("recipe"))
            results.append(ReelResponse(**reel_dict, tags=tags))

    return results
