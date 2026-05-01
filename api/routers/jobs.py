from uuid import UUID

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

from models import JobResponse

router = APIRouter(tags=["jobs"])


class JobStats(BaseModel):
    pending: int
    processing: int
    done: int
    failed: int


@router.get("/jobs/stats", response_model=JobStats)
async def get_job_stats(request: Request):
    pool = request.app.state.db
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            "SELECT status, COUNT(*) AS n FROM jobs GROUP BY status"
        )
    counts = {r["status"]: r["n"] for r in rows}
    return JobStats(
        pending=counts.get("pending", 0),
        processing=counts.get("processing", 0),
        done=counts.get("done", 0),
        failed=counts.get("failed", 0),
    )


@router.post("/jobs/reset-stuck")
async def reset_stuck_jobs(request: Request):
    """Reset all processing jobs back to pending (use after worker crash)."""
    pool = request.app.state.db
    async with pool.acquire() as conn:
        result = await conn.execute(
            """UPDATE jobs
               SET status = 'pending', error = 'Reset by admin', updated_at = NOW()
               WHERE status = 'processing'"""
        )
    count = int(result.split()[-1])
    return {"reset": count}


@router.get("/jobs/{job_id}", response_model=JobResponse)
async def get_job(job_id: UUID, request: Request):
    pool = request.app.state.db
    async with pool.acquire() as conn:
        row = await conn.fetchrow("SELECT * FROM jobs WHERE id = $1", job_id)
    if not row:
        raise HTTPException(404, "Job not found")
    return JobResponse(**dict(row))
