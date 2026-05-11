import asyncio
import logging
import re
from pathlib import Path
from urllib.parse import urlparse

import httpx

from config import settings

logger = logging.getLogger(__name__)

_HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; Scrollbase/1.0)"}


async def ingest(url: str, reel_id: str) -> dict:
    output_dir = Path(settings.data_dir) / "videos" / reel_id
    output_dir.mkdir(parents=True, exist_ok=True)

    # ── 1. Fetch HTML ─────────────────────────────────────────────────────────
    async with httpx.AsyncClient(timeout=15, follow_redirects=True) as client:
        resp = await client.get(url, headers=_HEADERS)
    resp.raise_for_status()
    html = resp.text

    # ── 2. Extract content via trafilatura ────────────────────────────────────
    body_text = ""
    title = None
    author = None
    published_at = None

    try:
        import trafilatura

        result = await asyncio.get_event_loop().run_in_executor(
            None,
            lambda: trafilatura.extract(
                html,
                include_metadata=True,
                include_comments=False,
                include_tables=True,
                output_format="json",
                with_metadata=True,
            ),
        )
        if result:
            import json
            data = json.loads(result)
            body_text = data.get("text") or ""
            title = data.get("title")
            author = data.get("author")
            date_str = data.get("date")
            if date_str:
                from datetime import datetime, timezone
                try:
                    published_at = datetime.fromisoformat(date_str).replace(tzinfo=timezone.utc)
                except Exception:
                    pass
    except Exception as exc:
        logger.warning("trafilatura failed for %s: %s", url, exc)

    # ── 3. BeautifulSoup fallback ─────────────────────────────────────────────
    if not body_text:
        try:
            from bs4 import BeautifulSoup

            def _bs_extract(h: str) -> str:
                soup = BeautifulSoup(h, "lxml")
                for tag in soup(["script", "style", "nav", "footer", "header"]):
                    tag.decompose()
                container = soup.find("article") or soup.find("main") or soup.body
                return container.get_text(separator="\n") if container else ""

            body_text = await asyncio.get_event_loop().run_in_executor(None, _bs_extract, html)
        except Exception as exc:
            logger.warning("BeautifulSoup fallback failed for %s: %s", url, exc)

    if not body_text:
        body_text = (
            "Content could not be extracted from this URL. "
            "It may be paywalled or require JavaScript."
        )

    # ── 4. Title fallback ─────────────────────────────────────────────────────
    if not title:
        og = re.search(r'<meta[^>]+property=["\']og:title["\'][^>]+content=["\'](.*?)["\']', html, re.I)
        if og:
            title = og.group(1)
        else:
            tag = re.search(r"<title[^>]*>(.*?)</title>", html, re.I | re.S)
            if tag:
                title = tag.group(1).strip()
        if not title:
            title = urlparse(url).netloc

    # ── 5. Thumbnail ──────────────────────────────────────────────────────────
    thumb_path = None
    og_img = re.search(r'<meta[^>]+property=["\']og:image["\'][^>]+content=["\'](.*?)["\']', html, re.I)
    if og_img:
        img_url = og_img.group(1)
        try:
            async with httpx.AsyncClient(timeout=10, follow_redirects=True) as client:
                img_resp = await client.get(img_url, headers=_HEADERS)
            if img_resp.status_code == 200:
                thumb_file = output_dir / "thumb.jpg"
                thumb_file.write_bytes(img_resp.content)
                thumb_path = str(thumb_file)
        except Exception:
            pass

    domain = urlparse(url).netloc.replace("www.", "")

    return {
        "title": title,
        "body_text": body_text,
        "author": author,
        "published_at": published_at,
        "thumbnail_path": thumb_path,
        "word_count": len(body_text.split()),
        "metadata": {
            "domain": domain,
            "word_count": len(body_text.split()),
            "author": author,
            "published_date": published_at.isoformat() if published_at else None,
        },
    }
