"""Tests for services/chunker.py — pure functions and DB interaction."""
import uuid
from unittest.mock import patch

import pytest

from services.chunker import _make_chunks, _split_sentences, chunk_reel

# ── _split_sentences ──────────────────────────────────────────────────────────

def test_split_sentences_basic():
    result = _split_sentences("Hello world. How are you? I am fine!")
    assert result == ["Hello world.", "How are you?", "I am fine!"]


def test_split_sentences_empty():
    assert _split_sentences("") == []


def test_split_sentences_whitespace_only():
    assert _split_sentences("   ") == []


def test_split_sentences_single_sentence():
    result = _split_sentences("Just one sentence.")
    assert result == ["Just one sentence."]


def test_split_sentences_no_punctuation():
    result = _split_sentences("No punctuation here")
    assert result == ["No punctuation here"]


# ── _make_chunks ──────────────────────────────────────────────────────────────

def test_make_chunks_empty_text():
    assert _make_chunks("") == []


def test_make_chunks_short_text():
    chunks = _make_chunks("Short text.")
    assert len(chunks) == 1
    assert chunks[0] == "Short text."


def test_make_chunks_splits_at_word_limit():
    from services.chunker import _CHUNK_WORDS
    # Build text that clearly exceeds one chunk: 2× the word limit
    sentence = " ".join(["word"] * 50) + "."
    text = " ".join([sentence] * (_CHUNK_WORDS // 25))
    chunks = _make_chunks(text)
    assert len(chunks) >= 2


def test_make_chunks_overlap():
    """Last N words of chunk N should appear at start of chunk N+1."""
    from services.chunker import _CHUNK_WORDS, _OVERLAP_WORDS
    sentence = " ".join(["word"] * 50) + "."
    text = " ".join([sentence] * (_CHUNK_WORDS // 20))
    chunks = _make_chunks(text)
    if len(chunks) >= 2:
        tail_of_first = chunks[0].split()[-_OVERLAP_WORDS:]
        head_of_second = chunks[1].split()[:_OVERLAP_WORDS]
        assert tail_of_first == head_of_second


# ── chunk_reel ────────────────────────────────────────────────────────────────

async def test_chunk_reel_empty_body_is_noop(mock_pool, mock_conn):
    await chunk_reel("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", "", mock_pool)
    mock_conn.execute.assert_not_called()
    mock_conn.executemany.assert_not_called()


async def test_chunk_reel_saves_chunks(mock_pool, mock_conn):
    body = "This is a sentence. " * 20  # enough text to produce at least one chunk
    fake_embedding = [0.1] * 384

    with patch("services.chunker._encode_batch", return_value=[fake_embedding] * 10):
        await chunk_reel(
            "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
            body,
            mock_pool,
            title="My Reel",
            summary="A short summary.",
        )

    mock_conn.execute.assert_called_once()      # DELETE
    mock_conn.executemany.assert_called_once()  # INSERT


async def test_chunk_reel_uses_transaction(mock_pool, mock_conn):
    """DELETE + INSERT must run inside a transaction."""
    body = "Sentence. " * 20
    fake_embedding = [0.0] * 384
    transaction_entered = []

    original_transaction = mock_conn.transaction

    from contextlib import asynccontextmanager

    @asynccontextmanager
    async def tracking_transaction():
        transaction_entered.append(True)
        async with original_transaction():
            yield

    mock_conn.transaction = tracking_transaction

    with patch("services.chunker._encode_batch", return_value=[fake_embedding] * 10):
        await chunk_reel(
            "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
            body,
            mock_pool,
        )

    assert transaction_entered, "chunk_reel must use a transaction"
