"""Tests for services/pipeline.py — uploaded media → processed reel."""
from unittest.mock import AsyncMock, patch

from services.pipeline import _process, index_text
from tests.conftest import REEL_ID, fake_reel


def test_index_text_includes_caption():
    """Silent reels and plain photos often have only a caption — it must still be searchable."""
    assert index_text("caption only", "", None) == "caption only"


def test_index_text_joins_all_sources():
    assert index_text("cap", "spoken", "on screen") == "cap\n\nspoken\n\non screen"


def _media(tmp_path, *names):
    folder = tmp_path / "media" / str(REEL_ID)
    folder.mkdir(parents=True)
    for n in ("thumb.jpg", *names):
        (folder / n).write_bytes(b"x")
    return folder


def _patches(has_audio: bool):
    return [
        patch("services.pipeline.extractor.extract_frames", AsyncMock(return_value=[])),
        patch("services.pipeline.extractor.get_duration", AsyncMock(return_value=12)),
        patch("services.pipeline.extractor.has_audio", AsyncMock(return_value=has_audio)),
        patch("services.pipeline.ocr.extract_text", AsyncMock(return_value="")),
        patch("services.pipeline.transcriber.transcribe", AsyncMock(return_value="hello")),
        patch("services.pipeline.categoriser.categorise", AsyncMock(return_value={"title": "T", "summary": "S"})),
        patch("services.pipeline.enricher.enrich", AsyncMock()),
        patch("services.pipeline.chunker.chunk_reel", AsyncMock()),
    ]


async def _run(tmp_path, mock_pool, has_audio=True):
    ps = _patches(has_audio)
    mocks = [p.start() for p in ps]
    try:
        with patch("config.settings.data_dir", str(tmp_path)):
            await _process(REEL_ID, "job", mock_pool)
    finally:
        for p in ps:
            p.stop()
    return dict(zip(["frames", "duration", "has_audio", "ocr", "transcribe", "categorise", "enrich", "chunk"], mocks))


async def test_silent_video_skips_transcription(tmp_path, mock_pool, mock_conn):
    """ffmpeg audio extraction fails on reels with no audio track; that must not fail the job."""
    _media(tmp_path, "00.mp4")
    mock_conn.fetchrow.return_value = fake_reel(title=None, caption="cap")

    m = await _run(tmp_path, mock_pool, has_audio=False)

    m["transcribe"].assert_not_called()
    m["chunk"].assert_awaited_once()


async def test_media_deleted_but_thumbnail_kept(tmp_path, mock_pool, mock_conn):
    """Videos are only needed once; the thumbnail is served by the library forever."""
    folder = _media(tmp_path, "00.mp4", "01.jpg")
    mock_conn.fetchrow.return_value = fake_reel(title=None)

    await _run(tmp_path, mock_pool)

    assert [f.name for f in folder.iterdir()] == ["thumb.jpg"]


async def test_resume_skips_completed_steps(tmp_path, mock_pool, mock_conn):
    """After a worker crash the job restarts; finished OCR/transcription must not be redone."""
    _media(tmp_path, "00.mp4")
    mock_conn.fetchrow.return_value = fake_reel(ocr_text="done", transcript="done", title=None)

    m = await _run(tmp_path, mock_pool)

    m["ocr"].assert_not_called()
    m["transcribe"].assert_not_called()
    m["categorise"].assert_awaited_once()


async def test_guide_from_categoriser_is_saved(tmp_path, mock_pool, mock_conn):
    """The web shows a steps card from reels.guide — dropping it here silently hides it."""
    _media(tmp_path, "00.mp4")
    mock_conn.fetchrow.return_value = fake_reel(ocr_text="", transcript="paso 1...", title=None)
    guide = {"name": "Cumplir tus sueños", "steps": ["Divide una hoja en cuatro."]}

    with patch("services.pipeline.categoriser.categorise", AsyncMock(return_value={"title": "T", "guide": guide})), \
         patch("services.pipeline.enricher.enrich", AsyncMock()), \
         patch("services.pipeline.chunker.chunk_reel", AsyncMock()), \
         patch("config.settings.data_dir", str(tmp_path)):
        await _process(REEL_ID, "job", mock_pool)

    update = next(c for c in mock_conn.execute.call_args_list if "guide = $8" in c.args[0])
    assert update.args[8] == guide


async def test_saved_page_without_media_is_processed(tmp_path, mock_pool, mock_conn):
    """Pages from POST /ingest/page have no media folder; that's expected, not a failed upload."""
    mock_conn.fetchrow.return_value = fake_reel(media_type="article", title=None, ocr_text=None, transcript=None, caption="text")

    m = await _run(tmp_path, mock_pool)

    m["ocr"].assert_not_called()
    m["categorise"].assert_awaited_once()
    m["chunk"].assert_awaited_once()
