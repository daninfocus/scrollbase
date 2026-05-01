"""
Reddit ingestion via the public JSON API — no credentials required.

Any Reddit URL works: post, comment permalink, or /r/sub/comments/id/ form.
"""
import logging
import re
from pathlib import Path

import httpx

from config import settings

logger = logging.getLogger(__name__)

# Match any Reddit post URL and extract the post ID
_POST_RE = re.compile(r"reddit\.com/r/[^/]+/comments/([A-Za-z0-9]+)")

_HEADERS = {
    "User-Agent": "Scrollbase/1.0 (personal archiver)",
    "Accept": "application/json",
}


def _post_id(url: str) -> str:
    m = _POST_RE.search(url)
    if not m:
        raise ValueError(f"Cannot extract Reddit post ID from URL: {url}")
    return m.group(1)


def _clean_url(url: str) -> str:
    """Return the canonical JSON API URL for a Reddit post."""
    post_id = _post_id(url)
    # Pull subreddit from original URL if present
    m = re.search(r"reddit\.com(/r/[^/]+/comments/[^/?#]+)", url)
    path = m.group(1) if m else f"/comments/{post_id}"
    return f"https://www.reddit.com{path}.json?limit=20&sort=best"


async def ingest(url: str, reel_id: str) -> dict:
    output_dir = Path(settings.data_dir) / "videos" / reel_id
    output_dir.mkdir(parents=True, exist_ok=True)

    api_url = _clean_url(url)
    logger.info("Fetching Reddit post: %s", api_url)

    async with httpx.AsyncClient(headers=_HEADERS, timeout=20, follow_redirects=True) as client:
        resp = await client.get(api_url)
        resp.raise_for_status()
        data = resp.json()

    # Reddit returns [post_listing, comments_listing]
    post_data = data[0]["data"]["children"][0]["data"]
    comments_raw = data[1]["data"]["children"] if len(data) > 1 else []

    title = post_data.get("title", "Untitled")
    author = post_data.get("author", "")
    subreddit = post_data.get("subreddit", "")
    score = post_data.get("score", 0)
    selftext = (post_data.get("selftext") or "").strip()
    num_comments = post_data.get("num_comments", 0)
    created_utc = post_data.get("created_utc")
    thumbnail = post_data.get("thumbnail") or ""

    # Build body text
    parts = [f"# {title}"]
    parts.append(
        f"**Posted by u/{author} in r/{subreddit}** | {score} upvotes | {num_comments} comments"
    )
    if selftext and selftext not in ("[deleted]", "[removed]"):
        parts.append(selftext)

    # Top-level comments, sorted by score, skip deleted/AutoModerator
    top_comments = [
        c["data"] for c in comments_raw
        if c.get("kind") == "t1"
        and c["data"].get("body") not in ("[deleted]", "[removed]", None)
        and c["data"].get("author") not in (None, "[deleted]", "AutoModerator")
    ]
    top_comments.sort(key=lambda c: c.get("score", 0), reverse=True)

    if top_comments:
        parts.append("---\n## Top Comments")
        for c in top_comments[:20]:
            parts.append(
                f"**u/{c['author']}** · {c.get('score', 0)} points\n{c['body']}"
            )
            parts.append("---")

    body_text = "\n\n".join(parts)

    # Download thumbnail if valid
    thumb_path = None
    if thumbnail.startswith("http"):
        try:
            async with httpx.AsyncClient(timeout=10) as client:
                r = await client.get(thumbnail)
            if r.status_code == 200 and "image" in r.headers.get("content-type", ""):
                thumb_file = output_dir / "thumb.jpg"
                thumb_file.write_bytes(r.content)
                thumb_path = str(thumb_file)
        except Exception:
            pass

    import datetime
    published_at = (
        datetime.datetime.fromtimestamp(created_utc, tz=datetime.timezone.utc).isoformat()
        if created_utc
        else None
    )

    return {
        "title": title,
        "body_text": body_text,
        "author": author,
        "published_at": published_at,
        "thumbnail_path": thumb_path,
        "word_count": len(body_text.split()),
        "metadata": {
            "subreddit": subreddit,
            "score": score,
            "comment_count": num_comments,
            "top_comments_ingested": len(top_comments[:20]),
        },
    }
