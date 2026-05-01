#!/usr/bin/env python3
"""
Backfill reel_chunks for all reels that have transcript/content but no chunks yet.

Usage (from repo root):
    docker compose exec api python /app/scripts/backfill_chunks.py

Or with a custom DATABASE_URL:
    DATABASE_URL=postgresql://... python scripts/backfill_chunks.py
"""
import asyncio
import logging
import os
import sys

import asyncpg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "api"))

from services.chunker import chunk_reel  # noqa: E402

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s: %(message)s")
logger = logging.getLogger(__name__)

DATABASE_URL = os.environ.get(
    "DATABASE_URL",
    "postgresql://scrollbase:scrollbase@localhost:5432/scrollbase",
)


async def main() -> None:
    pool = await asyncpg.create_pool(DATABASE_URL)

    rows = await pool.fetch(
        """
        SELECT r.id, r.source_type,
               COALESCE(r.transcript, '') AS body_text
        FROM reels r
        LEFT JOIN (
            SELECT DISTINCT reel_id FROM reel_chunks
        ) c ON c.reel_id = r.id
        WHERE c.reel_id IS NULL
          AND (r.transcript IS NOT NULL AND r.transcript <> '')
          AND r.processed_at IS NOT NULL
        ORDER BY r.created_at DESC
        """
    )

    total = len(rows)
    logger.info("Found %d reels without chunks", total)

    for i, row in enumerate(rows, 1):
        reel_id = str(row["id"])
        body = row["body_text"]
        logger.info("[%d/%d] Chunking reel %s (%d chars)", i, total, reel_id, len(body))
        try:
            await chunk_reel(reel_id, body, pool)
        except Exception as exc:
            logger.error("Failed to chunk reel %s: %s", reel_id, exc)

    await pool.close()
    logger.info("Done — chunked %d reels", total)


if __name__ == "__main__":
    asyncio.run(main())
