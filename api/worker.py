"""
Worker process — polls jobs table for pending work and runs the pipeline.
Runs as a separate Docker service alongside the API.
"""
import asyncio
import logging

from database import create_pool, init_db
from services.pipeline import run_pipeline

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
logger = logging.getLogger("worker")

_POLL_INTERVAL = 5       # seconds between polls when queue is empty
_STALE_MINUTES = 10      # jobs stuck in 'processing' longer than this get reset
_MAX_CONCURRENT = 3      # max simultaneous pipeline runs

_CLAIM_SQL = """
UPDATE jobs SET status = 'processing', updated_at = NOW()
WHERE id = (
    SELECT id FROM jobs
    WHERE status = 'pending'
    ORDER BY created_at
    LIMIT 1
    FOR UPDATE SKIP LOCKED
)
RETURNING id, reel_id
"""

# Reset jobs that got stuck in 'processing' (e.g. worker crashed mid-run).
# Pipeline checkpoints mean restarting from a partial state is safe.
_RECOVER_SQL = """
UPDATE jobs
SET status = 'pending', error = 'Recovered after worker crash', updated_at = NOW()
WHERE status = 'processing'
  AND updated_at < NOW() - ($1 || ' minutes')::INTERVAL
"""


async def recover_stale_jobs(pool) -> None:
    async with pool.acquire() as conn:
        result = await conn.execute(_RECOVER_SQL, str(_STALE_MINUTES))
    count = int(result.split()[-1])
    if count:
        logger.warning("Recovered %d stale job(s) stuck in processing", count)


async def _run_with_sem(sem: asyncio.Semaphore, reel_id: str, job_id: str, url: str, pool) -> None:
    async with sem:
        await run_pipeline(reel_id, job_id, url, pool)


async def run(pool) -> None:
    sem = asyncio.Semaphore(_MAX_CONCURRENT)
    poll_count = 0
    while True:
        try:
            # Check for stale jobs every 12 polls (~1 min)
            poll_count += 1
            if poll_count % 12 == 0:
                await recover_stale_jobs(pool)

            # Don't claim a new job if we're already at the concurrency cap
            if sem._value == 0:
                await asyncio.sleep(_POLL_INTERVAL)
                continue

            async with pool.acquire() as conn:
                row = await conn.fetchrow(_CLAIM_SQL)

            if row is None:
                await asyncio.sleep(_POLL_INTERVAL)
                continue

            job_id = str(row["id"])
            reel_id = str(row["reel_id"])

            async with pool.acquire() as conn:
                reel = await conn.fetchrow(
                    "SELECT url FROM reels WHERE id = $1", row["reel_id"]
                )

            if reel is None:
                logger.warning("Job %s has no matching reel, skipping", job_id)
                continue

            logger.info("Picked up job %s (concurrency slot %d/%d)",
                        job_id, _MAX_CONCURRENT - sem._value + 1, _MAX_CONCURRENT)
            asyncio.create_task(
                _run_with_sem(sem, reel_id, job_id, reel["url"], pool)
            )

        except Exception:
            logger.exception("Worker poll error")
            await asyncio.sleep(_POLL_INTERVAL)


async def main() -> None:
    logger.info("Scrollbase worker starting")
    pool = await create_pool()
    await init_db(pool)
    logger.info("Worker connected to database")
    # Recover any jobs left processing from a previous worker run
    await recover_stale_jobs(pool)
    await run(pool)


if __name__ == "__main__":
    asyncio.run(main())
