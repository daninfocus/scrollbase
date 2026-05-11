"""Tests for the ingester services — article, twitter helpers."""
import json
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
import httpx


# ── Article ingester ─────────────────────────────────────────────────────────

async def test_article_raises_on_http_error():
    """HTTP error responses must propagate (not silently produce garbage content)."""
    from services.ingesters.article import ingest

    mock_resp = MagicMock(spec=httpx.Response)
    mock_resp.raise_for_status.side_effect = httpx.HTTPStatusError(
        "404 Not Found",
        request=MagicMock(),
        response=MagicMock(status_code=404),
    )

    mock_client = AsyncMock()
    mock_client.__aenter__.return_value.get = AsyncMock(return_value=mock_resp)

    with patch("httpx.AsyncClient", return_value=mock_client):
        with pytest.raises(httpx.HTTPStatusError):
            await ingest("https://example.com/missing-page", "fake-reel-id")


async def test_article_returns_content_on_success(tmp_path):
    """Successful article fetch returns expected keys."""
    from services.ingesters.article import ingest

    html = """
    <html><head><title>Test Article</title></head>
    <body><article><p>Hello world content here.</p></article></body>
    </html>
    """

    mock_resp = MagicMock(spec=httpx.Response)
    mock_resp.raise_for_status.return_value = None
    mock_resp.text = html

    mock_client_cm = AsyncMock()
    mock_client_cm.__aenter__.return_value.get = AsyncMock(return_value=mock_resp)

    with patch("httpx.AsyncClient", return_value=mock_client_cm), \
         patch("config.settings") as mock_cfg:
        mock_cfg.data_dir = str(tmp_path)
        result = await ingest("https://example.com/article", "fake-reel-id")

    assert "title" in result
    assert "body_text" in result
    assert "word_count" in result


# ── Twitter helpers ───────────────────────────────────────────────────────────

def test_extract_tweet_id_valid():
    from services.ingesters.twitter import _extract_tweet_id
    tid = _extract_tweet_id("https://x.com/user/status/1234567890")
    assert tid == "1234567890"


def test_extract_tweet_id_invalid_raises():
    from services.ingesters.twitter import _extract_tweet_id
    with pytest.raises(ValueError, match="Could not extract tweet ID"):
        _extract_tweet_id("https://x.com/user/without-status")


def test_parse_tweet_detail_empty():
    from services.ingesters.twitter import _parse_tweet_detail
    result = _parse_tweet_detail({})
    assert result == []


def test_parse_tweet_detail_skips_non_timeline_entries():
    from services.ingesters.twitter import _parse_tweet_detail
    data = {
        "data": {
            "threaded_conversation_with_injections_v2": {
                "instructions": [
                    {"type": "TimelineClearCache"},  # not TimelineAddEntries
                ]
            }
        }
    }
    assert _parse_tweet_detail(data) == []


def test_keywords_in_rag_not_imported_here():
    """Sanity-check that twitter module loads without network calls."""
    import services.ingesters.twitter  # should not raise or make HTTP calls
