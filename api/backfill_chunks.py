#!/usr/bin/env python3
"""
Backfill reel_chunks for ALL processed reels, regenerating embeddings with
title+summary prefix so topic words are captured in every chunk vector.

Run inside the API container:
    docker compose exec api python backfill_chunks.py
"""
import asyncio
import logging
import os

import asyncpg

from services.chunker import chunk_reel

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s: %(message)s")
logger = logging.getLogger(__name__)

DATABASE_URL = os.environ.get(
    "DATABASE_URL",
    "postgresql://scrollbase:scrollbase@db:5432/scrollbase",
)


async def main() -> None:
    pool = await asyncpg.create_pool(DATABASE_URL)

    rows = await pool.fetch(
        """
        SELECT id,
               COALESCE(title, '')   AS title,
               COALESCE(summary, '') AS summary,
               COALESCE(transcript, '') AS body_text
        FROM reels
        WHERE processed_at IS NOT NULL
          AND transcript IS NOT NULL
          AND transcript <> ''
        ORDER BY created_at DESC
        """
    )

    total = len(rows)
    logger.info("Re-chunking %d reels (with title+summary prefix)", total)

    for i, row in enumerate(rows, 1):
        reel_id = str(row["id"])
        logger.info(
            "[%d/%d] %s — %d chars",
            i, total, row["title"] or reel_id[:8], len(row["body_text"]),
        )
        try:
            await chunk_reel(
                reel_id,
                row["body_text"],
                pool,
                title=row["title"],
                summary=row["summary"],
            )
        except Exception as exc:
            logger.error("Failed reel %s: %s", reel_id, exc)

    await pool.close()
    logger.info("Done")


if __name__ == "__main__":
    asyncio.run(main())
