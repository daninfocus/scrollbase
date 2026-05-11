"""Tests for services/rag.py — pure helpers and ask() with mocked deps."""
import json
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from services.rag import _keywords, _search_patterns


# ── _keywords ─────────────────────────────────────────────────────────────────

def test_keywords_removes_stop_words():
    kws = _keywords("what is the best way to learn python programming language")
    assert "what" not in kws
    assert "best" in kws
    assert "learn" in kws
    assert "python" in kws


def test_keywords_enforces_min_length():
    kws = _keywords("abc defg hello world")
    assert "abc" not in kws   # 3 chars — below minimum of 4
    assert "defg" in kws
    assert "hello" in kws
    assert "world" in kws


def test_keywords_deduplicates():
    kws = _keywords("python python python programming")
    assert kws.count("python") == 1


def test_keywords_caps_at_six():
    long_sentence = "alpha beta gamma delta epsilon zeta eta theta iota"
    kws = _keywords(long_sentence)
    assert len(kws) <= 6


def test_keywords_returns_empty_for_stop_word_only():
    kws = _keywords("what where when with from that")
    assert kws == []


# ── _search_patterns ──────────────────────────────────────────────────────────

def test_search_patterns_long_word_truncated():
    # Words longer than 8 chars → truncated to first 7 chars with ILIKE wildcards
    patterns = _search_patterns(["fermentation"])  # 12 chars
    assert patterns == ["%ferment%"]


def test_search_patterns_exactly_eight_chars_not_truncated():
    patterns = _search_patterns(["football"])  # 8 chars, not > 8
    assert patterns == ["%football%"]


def test_search_patterns_short_word_not_truncated():
    patterns = _search_patterns(["code"])  # 4 chars
    assert patterns == ["%code%"]


def test_search_patterns_multiple():
    patterns = _search_patterns(["python", "fermentation"])
    assert patterns == ["%python%", "%ferment%"]


# ── ask() ──────────────────────────────────────────────────────────────────────

async def test_ask_returns_no_content_message_when_no_chunks(mock_pool, mock_conn):
    from services.rag import ask

    mock_conn.fetch.return_value = []  # no vector results, no keyword results

    with patch("services.rag.embed", AsyncMock(return_value=[0.0] * 384)):
        result = await ask("What is the best exercise?", mock_pool)

    assert "don't have enough" in result["answer"].lower() or result["chunks_used"] == 0
    assert result["sources"] == []


async def test_ask_calls_anthropic_when_chunks_exist(mock_pool, mock_conn):
    from services.rag import ask

    chunk_row = {
        "reel_id": "11111111-1111-1111-1111-111111111111",
        "content": "Do push-ups every day for strength.",
        "chunk_index": 0,
        "title": "Fitness Reel",
        "url": "https://example.com/reel",
        "source_type": "reel",
        "similarity": 0.9,
    }
    mock_conn.fetch.return_value = [chunk_row]

    fake_message = MagicMock()
    fake_message.content = [MagicMock(text="Do push-ups!")]

    with patch("services.rag.embed", AsyncMock(return_value=[0.0] * 384)), \
         patch("anthropic.AsyncAnthropic") as mock_cls:
        mock_cls.return_value.messages.create = AsyncMock(return_value=fake_message)
        result = await ask("What exercises should I do?", mock_pool)

    assert result["answer"] == "Do push-ups!"
    assert result["chunks_used"] == 1
    assert len(result["sources"]) == 1
