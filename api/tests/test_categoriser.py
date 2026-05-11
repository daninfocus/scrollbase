"""Tests for services/categoriser.py — JSON parsing and Anthropic integration."""
import json
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from services.categoriser import categorise

_VALID_PAYLOAD = {
    "title": "How to make pasta",
    "summary": "A quick guide to making pasta.",
    "category": "Cooking",
    "tags": ["pasta", "cooking"],
    "language": "en",
    "entities": [],
    "recipe": None,
}


def _mock_anthropic(text: str):
    """Return a context-manager-compatible AsyncAnthropic mock."""
    fake_message = MagicMock()
    fake_message.content = [MagicMock(text=text)]
    mock_client = MagicMock()
    mock_client.messages.create = AsyncMock(return_value=fake_message)
    return mock_client


async def test_categorise_parses_valid_json():
    with patch("anthropic.AsyncAnthropic", return_value=_mock_anthropic(json.dumps(_VALID_PAYLOAD))):
        result = await categorise("transcript", "ocr text", "https://example.com", "fake-key")

    assert result["title"] == "How to make pasta"
    assert result["category"] == "Cooking"
    assert result["tags"] == ["pasta", "cooking"]


async def test_categorise_strips_json_markdown_fence():
    fenced = f"```json\n{json.dumps(_VALID_PAYLOAD)}\n```"
    with patch("anthropic.AsyncAnthropic", return_value=_mock_anthropic(fenced)):
        result = await categorise("transcript", "ocr text", "https://example.com", "fake-key")

    assert result["title"] == "How to make pasta"


async def test_categorise_strips_bare_code_fence():
    fenced = f"```\n{json.dumps(_VALID_PAYLOAD)}\n```"
    with patch("anthropic.AsyncAnthropic", return_value=_mock_anthropic(fenced)):
        result = await categorise("t", "o", "https://example.com", "fake-key")

    assert result["category"] == "Cooking"


async def test_categorise_invalid_json_raises_runtime_error():
    with patch("anthropic.AsyncAnthropic", return_value=_mock_anthropic("not valid json !!!")):
        with pytest.raises(RuntimeError, match="invalid JSON"):
            await categorise("t", "o", "https://example.com", "fake-key")


async def test_categorise_passes_api_key():
    captured_key = []

    def _capture(api_key):
        captured_key.append(api_key)
        return _mock_anthropic(json.dumps(_VALID_PAYLOAD))

    with patch("anthropic.AsyncAnthropic", side_effect=_capture):
        await categorise("t", "o", "https://example.com", "my-secret-key")

    assert captured_key == ["my-secret-key"]


async def test_categorise_truncates_long_inputs():
    """Inputs longer than the hard-coded limits should still work (not crash)."""
    long_transcript = "word " * 10_000
    long_ocr = "ocr " * 5_000

    with patch("anthropic.AsyncAnthropic", return_value=_mock_anthropic(json.dumps(_VALID_PAYLOAD))):
        result = await categorise(long_transcript, long_ocr, "https://example.com", "key")

    assert result["title"] == "How to make pasta"
