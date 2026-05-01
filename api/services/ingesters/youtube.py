import asyncio
import json
import logging
import re
from datetime import datetime, timezone
from pathlib import Path

from config import settings
from services import transcriber

logger = logging.getLogger(__name__)


def _parse_vtt(vtt_text: str) -> str:
    """Strip timestamps/tags from a VTT file and deduplicate adjacent lines."""
    lines = []
    seen = set()
    for line in vtt_text.splitlines():
        line = line.strip()
        # Skip headers, timestamps, cue IDs
        if not line or line.startswith("WEBVTT") or "-->" in line or line.isdigit():
            continue
        # Strip inline tags like <00:00:01.000><c>word</c>
        line = re.sub(r"<[^>]+>", "", line).strip()
        if not line:
            continue
        # Deduplicate: YouTube auto-captions repeat the previous line
        if line not in seen:
            lines.append(line)
            seen.add(line)
        # Rolling window — only keep last 5 lines in seen to allow re-use later
        if len(seen) > 5:
            seen.pop()
    return " ".join(lines)


async def ingest(url: str, reel_id: str, transcription_mode: str = "auto") -> dict:
    output_dir = Path(settings.data_dir) / "videos" / reel_id
    output_dir.mkdir(parents=True, exist_ok=True)

    # ── 1. Metadata ───────────────────────────────────────────────────────────
    cmd = ["yt-dlp", "--dump-json", "--no-download", url]
    proc = await asyncio.create_subprocess_exec(
        *cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE
    )
    stdout, stderr = await asyncio.wait_for(proc.communicate(), timeout=30)
    if proc.returncode != 0:
        raise RuntimeError(f"yt-dlp metadata failed: {stderr.decode()[:300]}")

    info = json.loads(stdout)
    title = info.get("title", "Untitled")
    channel = info.get("channel") or info.get("uploader", "")
    duration = info.get("duration", 0)
    chapters = info.get("chapters") or []
    upload_date = info.get("upload_date")  # YYYYMMDD string
    thumbnail_url = info.get("thumbnail")

    published_at = None
    if upload_date:
        try:
            published_at = datetime(
                int(upload_date[:4]), int(upload_date[4:6]), int(upload_date[6:]),
                tzinfo=timezone.utc,
            )
        except Exception:
            pass

    # ── 2. Thumbnail ──────────────────────────────────────────────────────────
    thumb_path = None
    if thumbnail_url:
        thumb_file = output_dir / "thumb.jpg"
        dl_cmd = ["yt-dlp", "--write-thumbnail", "--skip-download",
                  "--convert-thumbnails", "jpg",
                  "--output", str(output_dir / "thumb.%(ext)s"), url]
        dl_proc = await asyncio.create_subprocess_exec(
            *dl_cmd, stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL
        )
        await dl_proc.communicate()
        candidates = list(output_dir.glob("thumb.*"))
        if candidates:
            thumb_path = str(candidates[0])

    # ── 3. Transcript ─────────────────────────────────────────────────────────
    has_native_captions = False
    body_text = ""
    used_mode = transcription_mode

    if transcription_mode in ("captions", "auto"):
        vtt_cmd = [
            "yt-dlp",
            "--write-auto-sub", "--write-sub",
            "--sub-lang", "en",
            "--skip-download",
            "--convert-subs", "vtt",
            "--output", str(output_dir / "captions.%(ext)s"),
            url,
        ]
        vp = await asyncio.create_subprocess_exec(
            *vtt_cmd, stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL
        )
        await vp.communicate()
        vtt_files = list(output_dir.glob("*.vtt"))
        if vtt_files:
            body_text = _parse_vtt(vtt_files[0].read_text(encoding="utf-8", errors="ignore"))
            has_native_captions = True
            used_mode = "captions"
            for f in vtt_files:
                f.unlink(missing_ok=True)

    if not body_text and transcription_mode != "captions":
        # Download audio and run Whisper
        audio_path = output_dir / "audio.wav"
        audio_cmd = [
            "yt-dlp",
            "--format", "bestaudio",
            "--extract-audio", "--audio-format", "wav",
            "--output", str(output_dir / "audio.%(ext)s"),
            url,
        ]
        ap = await asyncio.create_subprocess_exec(
            *audio_cmd, stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.PIPE
        )
        _, err = await ap.communicate()
        if ap.returncode != 0:
            raise RuntimeError(f"yt-dlp audio download failed: {err.decode()[:300]}")

        # Resample to 16kHz mono
        wav_16k = output_dir / "audio_16k.wav"
        ff = await asyncio.create_subprocess_exec(
            "ffmpeg", "-y", "-i", str(audio_path),
            "-ar", "16000", "-ac", "1", str(wav_16k),
            stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL,
        )
        await ff.communicate()
        src = wav_16k if wav_16k.exists() else audio_path

        body_text = await transcriber.transcribe(src)
        used_mode = "whisper"

        for f in [audio_path, wav_16k]:
            if f.exists():
                f.unlink()

    # ── 4. Prepend chapter markers ────────────────────────────────────────────
    if chapters and body_text:
        header = "\n".join(
            f"## {ch.get('title', f'Chapter {i+1}')}" for i, ch in enumerate(chapters)
        )
        body_text = header + "\n\n" + body_text

    return {
        "title": title,
        "body_text": body_text,
        "author": channel,
        "published_at": published_at,
        "thumbnail_path": thumb_path,
        "word_count": len(body_text.split()),
        "metadata": {
            "channel": channel,
            "duration_seconds": duration,
            "chapters": chapters,
            "has_native_captions": has_native_captions,
            "transcription_mode": used_mode,
        },
    }
