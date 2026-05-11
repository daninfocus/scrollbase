import logging
import re
import uuid as _uuid
from typing import Optional

import anthropic
import asyncpg

from config import settings
from services.embedder import embed

logger = logging.getLogger(__name__)

_ANSWER_MODEL = "claude-haiku-4-5-20251001"

_ANSWER_SYSTEM = """You are a personal knowledge assistant. The user has saved content from videos, articles, threads, and social media. Answer questions using ONLY the provided context from their saved content.

Structure your answer based on the question type:
- Fitness/exercise: headers per muscle group or goal, bullet exercises with sets/reps/tips if mentioned
- Cooking: ingredients and techniques per dish, sourced to the relevant item
- Language learning: vocabulary or grammar rules grouped by theme
- Technical/how-to: numbered steps where applicable
- General: clear headers and bullet points

Always end with a ## Sources section listing each title you drew from. If context is insufficient, say so clearly and suggest what content they might want to save.

Respond in clean markdown only."""

_PAGE_SYSTEM = """You are building a personal wiki from the user's saved content. Generate a comprehensive, well-structured wiki page about the given topic.

Structure:
- Opening paragraph overview (3-4 sentences)
- ## sections for each major subtopic found in the content
- Bullet points and numbered lists for actionable information
- Extract specific details: exercises with reps, recipes with ingredients, vocabulary with definitions, techniques with steps
- Written in second person ("you can", "your")
- ## Key Takeaways section at the end with 3-5 bullet points

Be comprehensive. This page should make rewatching the source content unnecessary for most purposes. Format as clean markdown."""


_STOP_WORDS = {
    "about", "anything", "something", "everything", "what", "which", "where",
    "when", "with", "from", "that", "this", "have", "does", "tell", "show",
    "know", "find", "give", "some", "any", "all", "how", "the", "and", "for",
}


def _keywords(text: str) -> list[str]:
    """Extract significant words (>3 chars, not stop words) for keyword fallback."""
    words = re.findall(r"\b[a-zA-Z]{4,}\b", text.lower())
    return list(dict.fromkeys(w for w in words if w not in _STOP_WORDS))[:6]


def _search_patterns(keywords: list[str]) -> list[str]:
    """Return ILIKE patterns — words >8 chars are truncated to 7 to catch stemming variants.

    e.g. 'fermentation' → '%ferment%' which matches 'fermented', 'fermenting', etc.
    """
    return [f"%{kw[:7]}%" if len(kw) > 8 else f"%{kw}%" for kw in keywords]


async def ask(
    question: str,
    pool: asyncpg.Pool,
    category_id: Optional[int] = None,
    top_k: int = 8,
) -> dict:
    vec = await embed(question)
    vec_str = "[" + ",".join(str(x) for x in vec) + "]"
    keywords = _keywords(question)

    async with pool.acquire() as conn:
        # ── Vector search ──────────────────────────────────────────────────────
        vector_rows = await conn.fetch(
            """
            SELECT rc.reel_id, rc.content, rc.chunk_index,
                   r.title, r.url, r.source_type,
                   1 - (rc.embedding <=> $1::vector) AS similarity
            FROM reel_chunks rc
            JOIN reels r ON r.id = rc.reel_id
            WHERE ($2::integer IS NULL OR r.category_id = $2)
              AND rc.embedding IS NOT NULL
            ORDER BY rc.embedding <=> $1::vector
            LIMIT $3
            """,
            vec_str, category_id, top_k * 3,
        )

        # ── Keyword fallback (catches stemming/morphology gaps) ────────────────
        # Build explicit per-keyword conditions to avoid asyncpg ILIKE ANY() type issues.
        # Score 0.75 so keyword hits outrank off-topic vector results.
        keyword_rows: list = []
        if keywords:
            conds = " OR ".join(
                f"(r.title ILIKE ${i+2} OR r.summary ILIKE ${i+2} OR rc.content ILIKE ${i+2})"
                for i in range(len(keywords))
            )
            kw_params: list = [category_id] + _search_patterns(keywords)
            keyword_rows = await conn.fetch(
                f"""
                SELECT rc.reel_id, rc.content, rc.chunk_index,
                       r.title, r.url, r.source_type,
                       0.75::float AS similarity
                FROM reel_chunks rc
                JOIN reels r ON r.id = rc.reel_id
                WHERE ($1::integer IS NULL OR r.category_id = $1)
                  AND ({conds})
                LIMIT 10
                """,
                *kw_params,
            )

    # Merge: convert to dicts so we can sort uniformly
    seen_keys: set[tuple] = set()
    all_rows: list[dict] = []

    for r in vector_rows:
        key = (str(r["reel_id"]), r["chunk_index"])
        if key not in seen_keys:
            all_rows.append(dict(r))
            seen_keys.add(key)

    for r in keyword_rows:
        key = (str(r["reel_id"]), r["chunk_index"])
        if key not in seen_keys:
            all_rows.append(dict(r))
            seen_keys.add(key)

    # Sort by score descending so keyword hits (0.75) beat off-topic vector hits
    all_rows.sort(key=lambda r: float(r["similarity"]), reverse=True)
    rows = all_rows

    # Max 2 chunks per reel to keep diversity
    seen: dict[str, int] = {}
    selected = []
    for row in rows:
        rid = str(row["reel_id"])
        if seen.get(rid, 0) < 2:
            selected.append(row)
            seen[rid] = seen.get(rid, 0) + 1
        if len(selected) >= top_k:
            break

    if not selected:
        return {
            "answer": "I don't have enough saved content to answer this question yet. Save some relevant content first.",
            "sources": [],
            "chunks_used": 0,
        }

    context_parts = [
        f"[Source: {row['title'] or 'Untitled'} ({row['source_type'] or 'reel'})]\n{row['content']}"
        for row in selected
    ]
    context = "\n\n".join(context_parts)

    client = anthropic.AsyncAnthropic(api_key=settings.anthropic_api_key)
    message = await client.messages.create(
        model=_ANSWER_MODEL,
        max_tokens=2048,
        system=_ANSWER_SYSTEM,
        messages=[{"role": "user", "content": f"Question: {question}\n\nContext from saved content:\n{context}"}],
    )
    answer = message.content[0].text

    seen_ids: set[str] = set()
    sources = []
    for row in selected:
        rid = str(row["reel_id"])
        if rid not in seen_ids:
            sources.append({
                "reel_id": rid,
                "title": row["title"] or "Untitled",
                "chunk_index": row["chunk_index"],
                "content": row["content"][:200],
                "source_type": row["source_type"] or "reel",
                "score": float(row["similarity"]),
            })
            seen_ids.add(rid)

    return {"answer": answer, "sources": sources, "chunks_used": len(selected)}


async def generate_knowledge_page(
    topic: str,
    pool: asyncpg.Pool,
    category_id: Optional[int] = None,
) -> dict:
    rag_result = await ask(topic, pool, category_id=category_id, top_k=20)
    source_reel_ids = [s["reel_id"] for s in rag_result["sources"]]
    context_for_page = rag_result["answer"]

    client = anthropic.AsyncAnthropic(api_key=settings.anthropic_api_key)
    message = await client.messages.create(
        model=_ANSWER_MODEL,
        max_tokens=4096,
        system=_PAGE_SYSTEM,
        messages=[{"role": "user", "content": f"Topic: {topic}\n\nContext and initial answer:\n{context_for_page}"}],
    )
    content = message.content[0].text

    reel_uuid_list = [_uuid.UUID(r) for r in source_reel_ids]

    async with pool.acquire() as conn:
        page_id = await conn.fetchval(
            """
            INSERT INTO knowledge_pages (topic, category_id, content, reel_ids)
            VALUES ($1, $2, $3, $4)
            ON CONFLICT (topic) DO UPDATE
              SET content = EXCLUDED.content,
                  reel_ids = EXCLUDED.reel_ids,
                  category_id = EXCLUDED.category_id,
                  updated_at = NOW()
            RETURNING id
            """,
            topic, category_id, content, reel_uuid_list,
        )

    return {"page_id": str(page_id), "topic": topic, "content": content, "source_reel_ids": source_reel_ids}
