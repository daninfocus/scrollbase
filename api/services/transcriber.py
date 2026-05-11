"""
Local Whisper transcription via faster-whisper (ctranslate2 backend).

Device / model selection (all overridable via env vars):
  WHISPER_DEVICE=auto   → cuda if NVIDIA GPU detected, else cpu
  WHISPER_MODEL=auto    → large-v3 on GPU, small on CPU
  WHISPER_COMPUTE_TYPE=auto → float16 on GPU, int8 on CPU
"""
import asyncio
import logging
from pathlib import Path

from config import settings
from services.extractor import extract_audio

logger = logging.getLogger(__name__)

# Module-level singleton — loaded once, reused for every reel.
_model = None


def _resolve_device() -> str:
    if settings.whisper_device != "auto":
        return settings.whisper_device
    try:
        import ctranslate2
        if ctranslate2.get_cuda_device_count() > 0:
            logger.info("Whisper: NVIDIA GPU detected → using cuda")
            return "cuda"
    except Exception:
        pass
    logger.info("Whisper: no GPU detected → using cpu")
    return "cpu"


def _resolve_model(device: str) -> str:
    if settings.whisper_model != "auto":
        return settings.whisper_model
    return "large-v3" if device == "cuda" else "small"


def _resolve_compute_type(device: str) -> str:
    if settings.whisper_compute_type != "auto":
        return settings.whisper_compute_type
    return "float16" if device == "cuda" else "int8"


def _get_model():
    global _model
    if _model is None:
        from faster_whisper import WhisperModel

        device = _resolve_device()
        model_name = _resolve_model(device)
        compute_type = _resolve_compute_type(device)
        logger.info(
            "Loading Whisper model '%s' on %s with compute_type=%s",
            model_name, device, compute_type,
        )
        _model = WhisperModel(model_name, device=device, compute_type=compute_type)
        logger.info("Whisper model ready")
    return _model


def _run_transcription(audio_path: Path) -> str:
    model = _get_model()
    segments, info = model.transcribe(str(audio_path), beam_size=5)
    text = " ".join(seg.text for seg in segments).strip()
    logger.info(
        "Transcribed %.1fs of audio → %d chars (detected lang: %s)",
        info.duration, len(text), info.language,
    )
    return text


async def transcribe(video_path: Path) -> str:
    audio_path = await extract_audio(video_path)
    try:
        loop = asyncio.get_event_loop()
        return await loop.run_in_executor(None, _run_transcription, audio_path)
    finally:
        audio_path.unlink(missing_ok=True)


async def transcribe_audio(audio_path: Path) -> str:
    """Transcribe a pre-existing audio file (e.g. captured by the browser extension)."""
    loop = asyncio.get_event_loop()
    try:
        return await loop.run_in_executor(None, _run_transcription, audio_path)
    except Exception as exc:
        logger.error("Audio transcription failed for %s: %s", audio_path, exc)
        return ""
