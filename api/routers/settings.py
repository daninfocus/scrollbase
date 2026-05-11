from __future__ import annotations

import asyncio
import logging
import os
import re
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, HTTPException, UploadFile
from pydantic import BaseModel

from config import settings

logger = logging.getLogger(__name__)

_IG_URL_RE = re.compile(r"https?://(?:www\.)?instagram\.com/(reel|p)/([A-Za-z0-9_-]+)")

router = APIRouter(prefix="/settings", tags=["settings"])

_COOKIES_PATH = Path(settings.instagram_cookies) if settings.instagram_cookies else Path(settings.data_dir) / "instagram_cookies.txt"
_TWITTER_COOKIES_PATH = Path(settings.data_dir) / "twitter_cookies.txt"


class CookieStatus(BaseModel):
    exists: bool
    updated_at: str | None
    path: str


class TwitterCookieStatus(BaseModel):
    exists: bool
    updated_at: str | None


class TwitterCookiesBody(BaseModel):
    cookies: str


@router.get("/cookies", response_model=CookieStatus)
async def get_cookie_status():
    if _COOKIES_PATH.exists():
        mtime = _COOKIES_PATH.stat().st_mtime
        updated_at = datetime.fromtimestamp(mtime, tz=timezone.utc).isoformat()
    else:
        updated_at = None
    return CookieStatus(exists=_COOKIES_PATH.exists(), updated_at=updated_at, path=str(_COOKIES_PATH))


@router.post("/cookies", response_model=CookieStatus)
async def upload_cookies(file: UploadFile):
    if not file.filename:
        raise HTTPException(400, "No file provided")

    content = await file.read()
    if not content:
        raise HTTPException(400, "File is empty")

    # Basic sanity check — cookies.txt files start with a comment or a hostname
    first_line = content.split(b"\n")[0].decode("utf-8", errors="ignore").strip()
    if not (first_line.startswith("#") or "." in first_line):
        raise HTTPException(400, "File does not look like a Netscape cookies.txt file")

    _COOKIES_PATH.parent.mkdir(parents=True, exist_ok=True)
    _COOKIES_PATH.write_bytes(content)

    # Update the env so the running process picks it up immediately
    os.environ["INSTAGRAM_COOKIES"] = str(_COOKIES_PATH)

    mtime = _COOKIES_PATH.stat().st_mtime
    updated_at = datetime.fromtimestamp(mtime, tz=timezone.utc).isoformat()
    return CookieStatus(exists=True, updated_at=updated_at, path=str(_COOKIES_PATH))


class InstagramSavedResponse(BaseModel):
    urls: list[str]
    count: int


@router.post("/instagram/saved", response_model=InstagramSavedResponse)
async def fetch_instagram_saved(body: dict):
    username = (body.get("username") or "").strip().lstrip("@")
    if not username:
        raise HTTPException(400, "Instagram username is required")

    if not _COOKIES_PATH.exists():
        raise HTTPException(503, "No cookies file found — upload one in Settings first")

    cmd = [
        "gallery-dl", "-g",
        "--cookies", str(_COOKIES_PATH),
        f"https://www.instagram.com/{username}/saved/all-posts/",
    ]

    try:
        proc = await asyncio.create_subprocess_exec(
            *cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        stdout, stderr = await asyncio.wait_for(proc.communicate(), timeout=120)
    except FileNotFoundError:
        raise HTTPException(503, "gallery-dl is not installed in this container")
    except asyncio.TimeoutError:
        proc.kill()
        raise HTTPException(504, "Timed out fetching saved posts — try again")

    stdout_text = stdout.decode(errors="ignore")
    stderr_text = stderr.decode(errors="ignore")
    logger.info("gallery-dl exit=%d stdout_lines=%d stderr=%s",
                proc.returncode, len(stdout_text.splitlines()), stderr_text[:500])

    if proc.returncode != 0:
        last = stderr_text.strip().splitlines()[-1] if stderr_text.strip() else "unknown error"
        raise HTTPException(502, f"gallery-dl failed: {last}")

    urls = []
    for line in stdout_text.splitlines():
        m = _IG_URL_RE.search(line.strip())
        if m:
            kind, code = m.group(1), m.group(2)
            urls.append(f"https://www.instagram.com/{kind}/{code}/")

    urls = list(dict.fromkeys(urls))  # deduplicate, preserve order
    logger.info("Parsed %d Instagram URLs for user %s", len(urls), username)
    return InstagramSavedResponse(urls=urls, count=len(urls))


@router.get("/twitter-cookies", response_model=TwitterCookieStatus)
async def get_twitter_cookie_status():
    # Also treat TWITTER_COOKIES env var as "set" even if no file
    cookie_str = os.environ.get("TWITTER_COOKIES", "").strip()
    if _TWITTER_COOKIES_PATH.exists():
        mtime = _TWITTER_COOKIES_PATH.stat().st_mtime
        updated_at = datetime.fromtimestamp(mtime, tz=timezone.utc).isoformat()
        return TwitterCookieStatus(exists=True, updated_at=updated_at)
    if cookie_str:
        return TwitterCookieStatus(exists=True, updated_at=None)
    return TwitterCookieStatus(exists=False, updated_at=None)


@router.post("/twitter-cookies", response_model=TwitterCookieStatus)
async def save_twitter_cookies(body: TwitterCookiesBody):
    cookie_str = body.cookies.strip()
    if not cookie_str:
        raise HTTPException(400, "Cookie string is empty")
    if "auth_token" not in cookie_str:
        raise HTTPException(400, "Cookie string must contain auth_token")

    _TWITTER_COOKIES_PATH.parent.mkdir(parents=True, exist_ok=True)
    _TWITTER_COOKIES_PATH.write_text(cookie_str, encoding="utf-8")

    # Update env + in-process settings so twitter_session picks it up immediately
    os.environ["TWITTER_COOKIES"] = cookie_str
    settings.twitter_cookies = cookie_str

    mtime = _TWITTER_COOKIES_PATH.stat().st_mtime
    updated_at = datetime.fromtimestamp(mtime, tz=timezone.utc).isoformat()
    return TwitterCookieStatus(exists=True, updated_at=updated_at)
