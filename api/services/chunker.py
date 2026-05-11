import asyncio
import logging
import re
import uuid

import asyncpg

logger = logging.getLogger(__name__)

_CHUNK_WORDS = 300
_OVERLAP_WORDS = 50


def _split_sentences(text: str) -> list[str]:
    parts = re.split(r"(?<=[.!?])\s+", text.strip())
    return [p for p in parts if p.strip()]


def _make_chunks(text: str) -> list[str]:
    sentences = _split_sentences(text)
    chunks: list[str] = []
    current_words: list[str] = []

    for sent in sentences:
        words = sent.split()
        current_words.extend(words)
        if len(current_words) >= _CHUNK_WORDS:
            chunks.append(" ".join(current_words))
            current_words = current_words[-_OVERLAP_WORDS:]

    if current_words:
        chunks.append(" ".join(current_words))

    return chunks


def _encode_batch(texts: list[str]) -> list[list[float]]:
    from services.embedder import _get_model
    model = _get_model()
    return model.encode(texts, normalize_embeddings=True).tolist()


async def chunk_reel(
    reel_id: str,
    body_text: str,
    pool: asyncpg.Pool,
    *,
    title: str = "",
    summary: str = "",
) -> None:
    if not body_text or not body_text.strip():
        return

    reel_uuid = uuid.UUID(reel_id)
    chunks = _make_chunks(body_text)
    if not chunks:
        return

    # Prepend title + summary to each chunk before embedding so the reel topic
    # is represented in every chunk vector. The stored content stays unchanged.
    prefix = " ".join(filter(None, [title, summary])).strip()
    embed_inputs = [f"{prefix}\n{c}" if prefix else c for c in chunks]

    try:
        loop = asyncio.get_event_loop()
        embeddings: list[list[float]] = await loop.run_in_executor(None, _encode_batch, embed_inputs)
    except Exception as exc:
        logger.error("Embedding failed for reel %s: %s", reel_id, exc)
        return

    async with pool.acquire() as conn:
        async with conn.transaction():
            await conn.execute("DELETE FROM reel_chunks WHERE reel_id = $1", reel_uuid)
            rows = [
                (reel_uuid, i, chunk, "combined", "[" + ",".join(str(x) for x in emb) + "]")
                for i, (chunk, emb) in enumerate(zip(chunks, embeddings))
            ]
            await conn.executemany(
                """INSERT INTO reel_chunks (reel_id, chunk_index, content, source, embedding)
                   VALUES ($1, $2, $3, $4, $5::vector)""",
                rows,
            )

    logger.info("Chunked reel %s into %d chunks (prefix=%r)", reel_id, len(chunks), prefix[:40] if prefix else "")
