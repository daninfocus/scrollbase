import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware

from config import settings as _cfg
from database import create_pool, init_db
from rate_limit import limiter
from routers import ingest, jobs, knowledge, reels, search, settings

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    _cfg.validate()
    pool = await create_pool()
    await init_db(pool)
    app.state.db = pool
    yield
    await pool.close()


app = FastAPI(title="Scrollbase", version="0.1.0", lifespan=lifespan)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
app.add_middleware(SlowAPIMiddleware)
_origins = [o.strip() for o in _cfg.allowed_origins.split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def api_key_middleware(request: Request, call_next):
    if not _cfg.api_key or request.url.path in ("/health",):
        return await call_next(request)
    provided = (
        request.headers.get("X-API-Key", "")
        or request.query_params.get("api_key", "")
    )
    if provided != _cfg.api_key:
        return JSONResponse({"detail": "Invalid or missing API key"}, status_code=401)
    return await call_next(request)


@app.get("/health")
async def health(request: Request):
    pool = getattr(request.app.state, "db", None)
    if pool is None:
        return JSONResponse({"status": "starting", "db": "not ready"}, status_code=503)
    try:
        async with pool.acquire() as conn:
            await conn.fetchval("SELECT 1")
        return {"status": "ok", "db": "ok"}
    except Exception as exc:
        return JSONResponse(
            {"status": "degraded", "db": "error", "detail": str(exc)},
            status_code=503,
        )


app.include_router(ingest.router)
app.include_router(reels.router)
app.include_router(search.router)
app.include_router(jobs.router)
app.include_router(settings.router)
app.include_router(knowledge.router)
