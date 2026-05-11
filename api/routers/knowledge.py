import asyncio
import logging
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request

from models import (
    AskRequest, AskResponse, GeneratePageRequest,
    KnowledgePageDetail, KnowledgePageSummary,
)
from rate_limit import limiter
from services import rag

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/knowledge", tags=["knowledge"])

# In-memory store for async page-generation jobs
# { job_id: {"status": str, "page_id": str|None, "error": str|None} }
_gen_jobs: dict[str, dict] = {}


@router.post("/ask", response_model=AskResponse)
@limiter.limit("20/minute")
async def ask(request: Request, body: AskRequest):
    pool = request.app.state.db
    try:
        result = await rag.ask(body.question, pool, category_id=body.category)
    except RuntimeError as exc:
        raise HTTPException(503, str(exc))
    return AskResponse(**result)


@router.get("/pages", response_model=list[KnowledgePageSummary])
async def list_pages(request: Request):
    pool = request.app.state.db
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            """SELECT id, topic, category_id, generated_at, updated_at,
                      array_length(reel_ids, 1) AS reel_count
               FROM knowledge_pages ORDER BY updated_at DESC"""
        )
    return [
        KnowledgePageSummary(
            id=row["id"],
            topic=row["topic"],
            category_id=row["category_id"],
            generated_at=row["generated_at"],
            updated_at=row["updated_at"],
            reel_count=row["reel_count"] or 0,
        )
        for row in rows
    ]


@router.get("/pages/{page_id}", response_model=KnowledgePageDetail)
async def get_page(page_id: UUID, request: Request):
    pool = request.app.state.db
    async with pool.acquire() as conn:
        row = await conn.fetchrow("SELECT * FROM knowledge_pages WHERE id = $1", page_id)
    if not row:
        raise HTTPException(404, "Page not found")
    return KnowledgePageDetail(**dict(row))


@router.post("/pages/generate", status_code=202)
@limiter.limit("5/minute")
async def generate_page(request: Request, body: GeneratePageRequest):
    import uuid
    pool = request.app.state.db
    job_id = str(uuid.uuid4())

    # Evict old completed/failed jobs to prevent unbounded memory growth
    if len(_gen_jobs) > 200:
        stale = [k for k, v in _gen_jobs.items() if v["status"] in ("done", "failed")]
        for k in stale[:100]:
            del _gen_jobs[k]

    _gen_jobs[job_id] = {"status": "pending", "page_id": None, "error": None}

    async def _run():
        _gen_jobs[job_id]["status"] = "processing"
        try:
            result = await rag.generate_knowledge_page(
                body.topic, pool, category_id=body.category_id
            )
            _gen_jobs[job_id]["status"] = "done"
            _gen_jobs[job_id]["page_id"] = result["page_id"]
        except Exception as exc:
            logger.exception("Knowledge page generation failed: %s", exc)
            _gen_jobs[job_id]["status"] = "failed"
            _gen_jobs[job_id]["error"] = str(exc)

    asyncio.create_task(_run())
    return {"job_id": job_id}


@router.get("/pages/generate/{job_id}/status")
async def generation_status(job_id: str):
    job = _gen_jobs.get(job_id)
    if not job:
        raise HTTPException(404, "Generation job not found")
    return job


@router.delete("/pages/{page_id}")
async def delete_page(page_id: UUID, request: Request):
    pool = request.app.state.db
    async with pool.acquire() as conn:
        result = await conn.execute(
            "DELETE FROM knowledge_pages WHERE id = $1", page_id
        )
    if result == "DELETE 0":
        raise HTTPException(404, "Page not found")
    return {"deleted": True}
