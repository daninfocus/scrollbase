import asyncio
import logging
from pathlib import Path

import easyocr

from config import settings

logger = logging.getLogger(__name__)

_reader: easyocr.Reader | None = None
_MODEL_DIR = str(Path(settings.data_dir) / "models" / "easyocr")
_MIN_CONFIDENCE = 0.35
_MIN_CHARS = 3


def _has_cuda() -> bool:
    try:
        import ctranslate2
        return ctranslate2.get_cuda_device_count() > 0
    except Exception:
        return False


def _get_reader() -> easyocr.Reader:
    global _reader
    if _reader is None:
        use_gpu = settings.whisper_device == "cuda" or (
            settings.whisper_device == "auto" and _has_cuda()
        )
        logger.info("Loading EasyOCR reader (gpu=%s, model_dir=%s)…", use_gpu, _MODEL_DIR)
        _reader = easyocr.Reader(
            ["en"],
            gpu=use_gpu,
            model_storage_directory=_MODEL_DIR,
            download_enabled=True,
        )
    return _reader


def _ocr_frame(frame_path: Path) -> str:
    reader = _get_reader()
    results = reader.readtext(str(frame_path))
    lines = [
        text.strip()
        for (_, text, conf) in results
        if conf >= _MIN_CONFIDENCE and len(text.strip()) >= _MIN_CHARS
    ]
    return "\n".join(lines)


async def extract_text(frame_paths: list[Path]) -> str:
    loop = asyncio.get_event_loop()
    seen: set[str] = set()

    for frame_path in frame_paths:
        text = await loop.run_in_executor(None, _ocr_frame, frame_path)
        if text:
            seen.add(text)

    combined = "\n---\n".join(seen)
    logger.info("OCR produced %d chars from %d frames", len(combined), len(frame_paths))
    return combined
