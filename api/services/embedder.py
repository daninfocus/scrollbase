"""
Local sentence-transformers embeddings.

Model selection:
  EMBED_MODEL=all-MiniLM-L6-v2   (default) — 80 MB, 384-dim, very fast on CPU
  EMBED_MODEL=all-mpnet-base-v2  — 420 MB, 768-dim, higher quality
  EMBED_DIM must match the chosen model (set in .env).

The model is downloaded from HuggingFace on first use and cached in the
models volume (/root/.cache/huggingface) so subsequent starts are instant.
"""
import asyncio
import logging

from config import settings

logger = logging.getLogger(__name__)

_model = None


def _get_model():
    global _model
    if _model is None:
        from sentence_transformers import SentenceTransformer
        logger.info("Loading embedding model '%s'", settings.embed_model)
        _model = SentenceTransformer(settings.embed_model)
        logger.info("Embedding model ready (dim=%d)", settings.embed_dim)
    return _model


def _run_embed(text: str) -> list[float]:
    model = _get_model()
    vector = model.encode(text, normalize_embeddings=True)
    return vector.tolist()


async def embed(text: str) -> list[float]:
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(None, _run_embed, text)
