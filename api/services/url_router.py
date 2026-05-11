import asyncio
import json
import logging
import re
from urllib.parse import urlparse

import httpx

from config import settings

logger = logging.getLogger(__name__)

_YOUTUBE_RE = re.compile(
    r"(?:youtube\.com/(?:watch|shorts|live)|youtu\.be/)", re.I
)
_TWITTER_RE = re.compile(r"(?:twitter\.com|x\.com)/", re.I)
_REDDIT_RE = re.compile(r"reddit\.com/r/", re.I)
_INSTAGRAM_RE = re.compile(r"instagram\.com/(?:reel|p)/", re.I)
_TIKTOK_RE = re.compile(r"(?:tiktok\.com|vm\.tiktok\.com)/", re.I)


def detect_source_type(url: str) -> str:
    if _YOUTUBE_RE.search(url):
        return "youtube"
    if _TWITTER_RE.search(url):
        return "tweet_thread"
    if _REDDIT_RE.search(url):
        return "reddit"
    if _TIKTOK_RE.search(url):
        return "tiktok"
    if _INSTAGRAM_RE.search(url):
        return "reel"
    return "article"


async def fetch_url_preview(url: str) -> dict:
    """Quick metadata fetch for the ingest dialog. Always returns fast."""
    source_type = detect_source_type(url)
    result = {"source_type": source_type, "title": None, "thumbnail": None}

    try:
        if source_type == "youtube":
            result.update(await _preview_youtube(url))
        elif source_type == "tiktok":
            result.update(await _preview_tiktok(url))
        elif source_type == "reddit":
            result.update(await _preview_reddit(url))
        elif source_type == "article":
            result.update(await _preview_article(url))
        # twitter/instagram: skip — unreliable without auth
    except Exception as exc:
        logger.debug("Preview failed for %s: %s", url, exc)

    return result


async def _preview_tiktok(url: str) -> dict:
    """yt-dlp can fetch TikTok metadata without downloading."""
    cmd = ["yt-dlp", "--dump-json", "--no-download", url]
    proc = await asyncio.create_subprocess_exec(
        *cmd,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.DEVNULL,
    )
    try:
        stdout, _ = await asyncio.wait_for(proc.communicate(), timeout=15)
    except asyncio.TimeoutError:
        proc.kill()
        return {}
    if proc.returncode != 0:
        return {}
    info = json.loads(stdout)
    return {
        "title": info.get("title") or info.get("description"),
        "thumbnail": info.get("thumbnail"),
        "author": info.get("uploader") or info.get("creator"),
    }


async def _preview_youtube(url: str) -> dict:
    cmd = ["yt-dlp", "--dump-json", "--no-download", url]
    proc = await asyncio.create_subprocess_exec(
        *cmd,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.DEVNULL,
    )
    try:
        stdout, _ = await asyncio.wait_for(proc.communicate(), timeout=15)
    except asyncio.TimeoutError:
        proc.kill()
        return {}
    if proc.returncode != 0:
        return {}
    info = json.loads(stdout)
    return {
        "title": info.get("title"),
        "thumbnail": info.get("thumbnail"),
    }


async def _preview_reddit(url: str) -> dict:
    # Reddit's JSON API — no auth needed for public posts
    json_url = url.rstrip("/") + ".json?limit=0"
    async with httpx.AsyncClient(timeout=8, follow_redirects=True) as client:
        r = await client.get(json_url, headers={"User-Agent": settings.reddit_user_agent})
    if r.status_code != 200:
        return {}
    data = r.json()
    title = data[0]["data"]["children"][0]["data"].get("title")
    return {"title": title}


async def _preview_article(url: str) -> dict:
    async with httpx.AsyncClient(timeout=8, follow_redirects=True) as client:
        r = await client.get(
            url,
            headers={"User-Agent": "Mozilla/5.0 (compatible; Scrollbase/1.0)"},
        )
    if r.status_code != 200:
        return {}
    html = r.text
    # og:title first, fallback to <title>
    og = re.search(r'<meta[^>]+property=["\']og:title["\'][^>]+content=["\'](.*?)["\']', html, re.I)
    if og:
        return {"title": og.group(1)}
    tag = re.search(r"<title[^>]*>(.*?)</title>", html, re.I | re.S)
    if tag:
        return {"title": tag.group(1).strip()}
    return {}
