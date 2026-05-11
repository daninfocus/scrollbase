from __future__ import annotations

from functools import lru_cache
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    # Database
    database_url: str = "postgresql://scrollbase:scrollbase@db:5432/scrollbase"

    # API keys
    anthropic_api_key: str = ""
    api_key: str = ""  # X-API-Key header — blank = auth disabled

    # Storage
    data_dir: str = "/data"
    instagram_cookies: str | None = None
    tiktok_cookies: str | None = None  # path to Netscape cookies.txt for TikTok

    # ── Whisper (transcription) ────────────────────────────────────────────────
    # WHISPER_MODEL: tiny | base | small | medium | large-v3 | auto
    #   auto → large-v3 on GPU, small on CPU
    whisper_model: str = "auto"

    # WHISPER_DEVICE: auto | cpu | cuda
    #   auto → cuda if an NVIDIA GPU is detected, otherwise cpu
    whisper_device: str = "auto"

    # WHISPER_COMPUTE_TYPE: auto | int8 | float16 | float32
    #   auto → float16 on GPU (fast), int8 on CPU (memory-efficient)
    whisper_compute_type: str = "auto"

    # ── Embeddings (semantic search) ──────────────────────────────────────────
    # Any sentence-transformers model name from HuggingFace Hub.
    # Default is all-MiniLM-L6-v2 (80 MB, 384-dim, fast on CPU).
    # Higher quality option: all-mpnet-base-v2 (420 MB, 768-dim).
    embed_model: str = "all-MiniLM-L6-v2"
    embed_dim: int = 384   # must match the model above

    # Phase 2: Twitter/X (optional — enables full thread scraping via twscrape)
    # Preferred: paste cookie string from browser DevTools (Application → Cookies)
    # Minimum required cookies: auth_token and ct0
    # e.g. TWITTER_COOKIES=auth_token=abc123; ct0=xyz789
    twitter_cookies: str = ""
    # Alternative: username + password (less reliable, may trigger 2FA)
    twitter_username: str = ""
    twitter_password: str = ""

    # CORS — comma-separated list of allowed origins, or "*" to allow all.
    # Default is "*" which is fine for self-hosted deployments behind a local network.
    # Example: ALLOWED_ORIGINS=https://scrollbase.example.com
    allowed_origins: str = "*"

    model_config = {"env_file": ".env"}

    def validate(self) -> None:
        if not self.anthropic_api_key:
            raise RuntimeError(
                "ANTHROPIC_API_KEY is not set. "
                "Add it to your .env file or environment before starting Scrollbase."
            )


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
