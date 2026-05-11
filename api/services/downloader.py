from __future__ import annotations

import asyncio
import json
import logging
from pathlib import Path

logger = logging.getLogger(__name__)

_VIDEO_EXTS = {".mp4", ".webm", ".mkv", ".avi", ".mov"}
_THUMB_EXTS = {".jpg", ".jpeg", ".png", ".webp"}


async def download(
    url: str,
    output_dir: Path,
    cookies_file: str | None = None,
) -> tuple[Path, Path | None, str]:
    """Returns (video_path, thumb_path, canonical_url).
    canonical_url is the resolved URL after any redirects yt-dlp follows."""
    output_dir.mkdir(parents=True, exist_ok=True)

    cmd = [
        "yt-dlp",
        "--output", str(output_dir / "video.%(ext)s"),
        "--write-thumbnail",
        "--write-info-json",          # writes video.info.json with webpage_url
        "--convert-thumbnails", "jpg",
        "--no-playlist",
        "--merge-output-format", "mp4",
        url,
    ]
    if cookies_file:
        cmd.extend(["--cookies", cookies_file])

    logger.info("Downloading %s", url)
    proc = await asyncio.create_subprocess_exec(
        *cmd,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    stdout, stderr = await proc.communicate()

    if proc.returncode != 0:
        raise RuntimeError(f"yt-dlp failed (exit {proc.returncode}): {stderr.decode()}")

    video_path = next((f for f in output_dir.iterdir() if f.suffix in _VIDEO_EXTS), None)
    thumb_path = next((f for f in output_dir.iterdir() if f.suffix in _THUMB_EXTS), None)

    if video_path is None:
        raise RuntimeError(f"yt-dlp produced no video file in {output_dir}")

    # Read canonical URL from the info JSON yt-dlp writes alongside the video
    canonical_url = url
    info_files = list(output_dir.glob("*.info.json"))
    if info_files:
        try:
            info = json.loads(info_files[0].read_text(encoding="utf-8"))
            canonical_url = info.get("webpage_url") or url
            info_files[0].unlink()  # clean up — we only needed webpage_url
        except Exception:
            pass

    if canonical_url != url:
        logger.info("Canonical URL resolved: %s -> %s", url, canonical_url)

    logger.info("Downloaded video=%s thumbnail=%s", video_path.name, thumb_path and thumb_path.name)
    return video_path, thumb_path, canonical_url
