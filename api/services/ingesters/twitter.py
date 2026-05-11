from __future__ import annotations

"""
Twitter/X ingester.

Fetches tweets via Twitter's internal GraphQL API (cookie auth).
Falls back to oEmbed for metadata, then follows any linked article.
twscrape is NOT used — its session-verification loop against x.com/tesla
hits an IndexError with current Twitter HTML, permanently locking accounts.
"""

import asyncio
import json
import logging
import math
import re
from pathlib import Path
from urllib.parse import urlparse

import httpx

from config import settings

logger = logging.getLogger(__name__)

_TWEET_ID_RE = re.compile(r"/status/(\d+)")
_TCO_RE = re.compile(r"https://t\.co/\S+")
_TWITTER_DOMAINS = {"twitter.com", "x.com", "t.co", "mobile.twitter.com"}
_X_ARTICLE_RE = re.compile(r"https?://(?:www\.)?x\.com/i/article/(\d+)")

# Twitter's public web-app bearer token — extract from Twitter JS if this stops working:
# open x.com devtools → network → filter "api/graphql" → request headers → Authorization
_BEARER = "AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8jnAaa6Oi0n3bCKMSKDnfqIxFJ3"
# GraphQL query ID for TweetDetail — update here if Twitter rotates it
_GQL_ID = "BoHLKeBvibdYDiJON1oqTg"

_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
)


# ── Helpers ───────────────────────────────────────────────────────────────────

def _extract_tweet_id(url: str) -> str:
    m = _TWEET_ID_RE.search(url)
    if not m:
        raise ValueError(f"Could not extract tweet ID from URL: {url}")
    return m.group(1)


def _load_cookie_str() -> str:
    p = Path(settings.data_dir) / "twitter_cookies.txt"
    if p.exists():
        return p.read_text(encoding="utf-8").strip()
    return (settings.twitter_cookies or "").strip()


def _auth_headers(cookie_str: str) -> dict:
    ct0 = re.search(r"ct0=([^;,\s]+)", cookie_str)
    if not ct0:
        raise ValueError("ct0 cookie not found — check your Twitter cookie string")
    return {
        "authorization": f"Bearer {_BEARER}",
        "cookie": cookie_str,
        "x-csrf-token": ct0.group(1).strip(),
        "x-twitter-auth-type": "OAuth2Session",
        "x-twitter-active-user": "yes",
        "x-twitter-client-language": "en",
        "x-client-uuid": "00000000-0000-0000-0000-000000000000",
        "User-Agent": _UA,
        "Accept": "*/*",
        "Accept-Language": "en-US,en;q=0.9",
        "Referer": "https://x.com/",
        "Origin": "https://x.com",
    }


# ── Direct GraphQL tweet fetch ────────────────────────────────────────────────

def _extract_result(result: dict) -> dict | None:
    if not result:
        return None
    if result.get("__typename") == "TweetWithVisibilityResults":
        result = result.get("tweet", {})
    legacy = result.get("legacy", {})
    if not legacy:
        return None
    user_legacy = (
        result.get("core", {})
        .get("user_results", {})
        .get("result", {})
        .get("legacy", {})
    )
    return {
        "id": legacy.get("id_str", ""),
        "text": legacy.get("full_text", ""),
        "screen_name": user_legacy.get("screen_name", ""),
        "name": user_legacy.get("name", ""),
        "created_at": legacy.get("created_at", ""),
    }


def _parse_tweet_detail(data: dict) -> list[dict]:
    tweets: list[dict] = []
    instructions = (
        data.get("data", {})
        .get("threaded_conversation_with_injections_v2", {})
        .get("instructions", [])
    )
    for inst in instructions:
        if inst.get("type") != "TimelineAddEntries":
            continue
        for entry in inst.get("entries", []):
            content = entry.get("content", {})
            # Single-item entry
            item = content.get("itemContent", {})
            if item.get("itemType") == "TimelineTweet":
                t = _extract_result(item.get("tweet_results", {}).get("result", {}))
                if t:
                    tweets.append(t)
            # Module/thread entries
            for sub in content.get("items", []):
                r = (
                    sub.get("item", {})
                    .get("itemContent", {})
                    .get("tweet_results", {})
                    .get("result", {})
                )
                t = _extract_result(r)
                if t:
                    tweets.append(t)
    return tweets


async def _fetch_tweet_graphql(tweet_id: str, cookie_str: str) -> dict | None:
    """Call Twitter's internal TweetDetail GraphQL endpoint directly."""
    if not cookie_str:
        return None
    try:
        headers = _auth_headers(cookie_str)
    except ValueError as exc:
        logger.warning("Twitter auth header error: %s", exc)
        return None

    variables = {
        "focalTweetId": tweet_id,
        "referrer": "home",
        "count": 20,
        "includePromotedContent": True,
        "withCommunity": True,
        "withQuickPromoteEligibilityTweetFields": True,
        "withBirdwatchNotes": True,
        "withVoice": True,
        "withV2Timeline": True,
    }
    features = {
        "rweb_lists_timeline_redesign_enabled": True,
        "responsive_web_graphql_exclude_directive_enabled": True,
        "verified_phone_label_enabled": False,
        "creator_subscriptions_tweet_preview_api_enabled": True,
        "responsive_web_graphql_timeline_navigation_enabled": True,
        "responsive_web_graphql_skip_user_profile_image_extensions_enabled": False,
        "tweetypie_unmention_optimization_enabled": True,
        "responsive_web_edit_tweet_api_enabled": True,
        "graphql_is_translatable_rweb_tweet_is_translatable_enabled": True,
        "view_counts_everywhere_api_enabled": True,
        "longform_notetweets_consumption_enabled": True,
        "tweet_awards_web_tipping_enabled": False,
        "freedom_of_speech_not_reach_fetch_enabled": True,
        "standardized_nudges_misinfo": True,
        "tweet_with_visibility_results_has_tweet_result_enabled": True,
        "longform_notetweets_rich_text_read_enabled": True,
        "longform_notetweets_inline_media_enabled": True,
        "responsive_web_enhance_cards_enabled": False,
    }

    url = f"https://x.com/i/api/graphql/{_GQL_ID}/TweetDetail"
    params = {"variables": json.dumps(variables), "features": json.dumps(features)}

    try:
        async with httpx.AsyncClient(timeout=15, headers=headers) as client:
            resp = await client.get(url, params=params)

        if resp.status_code == 403:
            logger.warning("Twitter GraphQL 403 — cookies may be expired")
            return None
        if resp.status_code != 200:
            logger.warning("Twitter GraphQL %d for tweet %s", resp.status_code, tweet_id)
            return None

        tweets = _parse_tweet_detail(resp.json())
        if not tweets:
            return None

        focal = next((t for t in tweets if t["id"] == tweet_id), tweets[0])
        author_handle = focal["screen_name"]
        author_name = focal["name"]

        thread = sorted(
            [t for t in tweets if t["screen_name"] == author_handle],
            key=lambda t: t["created_at"],
        )
        body_text = "\n\n---\n\n".join(t["text"] for t in thread) if thread else focal["text"]

        return {
            "body_text": body_text,
            "author": author_name,
            "author_handle": author_handle,
            "tweet_count": len(thread) or 1,
        }

    except Exception as exc:
        logger.warning("Twitter GraphQL failed for %s: %s", tweet_id, exc)
        return None


# ── oEmbed fallback ───────────────────────────────────────────────────────────

async def _oembed_fallback(url: str) -> dict:
    oembed_url = f"https://publish.twitter.com/oembed?url={url}"
    async with httpx.AsyncClient(timeout=10) as client:
        r = await client.get(oembed_url)
    if r.status_code != 200:
        raise RuntimeError(f"oEmbed request failed: {r.status_code}")
    data = r.json()
    html = data.get("html", "")
    text = re.sub(r"<[^>]+>", " ", html).strip()
    return {"body_text": text, "author": data.get("author_name", ""), "partial": True}


# ── Link expansion ────────────────────────────────────────────────────────────

async def _resolve_tco(tco_url: str, cookie_str: str = "") -> str | None:
    """Resolve a t.co URL — pass cookies so x.com/i/article redirects aren't bounced to homepage."""
    try:
        headers = {"User-Agent": _UA}
        if cookie_str:
            try:
                headers.update(_auth_headers(cookie_str))
            except ValueError:
                pass
        async with httpx.AsyncClient(timeout=10, follow_redirects=True) as client:
            resp = await client.head(tco_url, headers=headers)
            final = str(resp.url)
            # HEAD didn't redirect (some servers ignore HEAD) — fall back to GET
            if final == tco_url:
                resp = await client.get(tco_url, headers=headers)
                final = str(resp.url)
        logger.info("t.co resolved: %s → %s", tco_url, final)
        return final
    except Exception as exc:
        logger.debug("Failed to resolve %s: %s", tco_url, exc)
        return None


async def _fetch_x_article(article_url: str, cookie_str: str) -> dict | None:
    if not cookie_str:
        return None
    try:
        headers = _auth_headers(cookie_str)
    except ValueError:
        return None
    try:
        async with httpx.AsyncClient(timeout=20, follow_redirects=True, headers=headers) as client:
            resp = await client.get(article_url)
        if resp.status_code != 200:
            logger.warning("X article %s → %d", article_url, resp.status_code)
            return None
        import trafilatura
        result = await asyncio.get_event_loop().run_in_executor(
            None,
            lambda: trafilatura.extract(resp.text, output_format="json", with_metadata=True),
        )
        if not result:
            return None
        d = json.loads(result)
        body_text = d.get("text") or ""
        if len(body_text.split()) < 50:
            return None
        return {
            "title": d.get("title"),
            "body_text": body_text,
            "author": d.get("author"),
            "published_at": None,
            "thumbnail_path": None,
            "word_count": len(body_text.split()),
            "metadata": {"domain": "x.com", "article_url": article_url},
        }
    except Exception as exc:
        logger.warning("X article fetch failed %s: %s", article_url, exc)
        return None


async def _try_article_from_tweet(body_text: str, reel_id: str, cookie_str: str) -> dict | None:
    if len(body_text.split()) > 80:
        return None
    tco_matches = _TCO_RE.findall(body_text)
    if not tco_matches:
        return None

    for tco_url in tco_matches:
        resolved = await _resolve_tco(tco_url, cookie_str)
        if not resolved:
            continue

        if _X_ARTICLE_RE.match(resolved):
            logger.info("Tweet links to X article %s", resolved)
            data = await _fetch_x_article(resolved, cookie_str)
            if data:
                return data
            continue

        domain = urlparse(resolved).netloc.replace("www.", "")
        if domain in _TWITTER_DOMAINS:
            continue

        logger.info("Tweet links to external article %s", resolved)
        try:
            from services.ingesters import article as article_ingester
            data = await article_ingester.ingest(resolved, reel_id)
            if len((data.get("body_text") or "").split()) > 100:
                return data
        except Exception as exc:
            logger.warning("Article ingest failed for %s: %s", resolved, exc)

    return None


# ── Main entry point ──────────────────────────────────────────────────────────

async def ingest(url: str, reel_id: str) -> dict:
    output_dir = Path(settings.data_dir) / "videos" / reel_id
    output_dir.mkdir(parents=True, exist_ok=True)

    tweet_id = _extract_tweet_id(url)
    cookie_str = _load_cookie_str()

    body_text = ""
    author = ""
    author_handle = ""
    tweet_count = 1
    thumb_path = None

    # ── 1. Direct GraphQL (no twscrape, no broken verification) ──────────────
    gql_result = await _fetch_tweet_graphql(tweet_id, cookie_str)
    if gql_result:
        body_text = gql_result["body_text"]
        author = gql_result["author"]
        author_handle = gql_result["author_handle"]
        tweet_count = gql_result["tweet_count"]
        logger.info("Twitter GraphQL: fetched %d tweet(s) for %s", tweet_count, tweet_id)
    else:
        # ── 2. oEmbed fallback ────────────────────────────────────────────────
        logger.info("Falling back to oEmbed for %s", url)
        try:
            fb = await _oembed_fallback(url)
            body_text = fb["body_text"]
            author = fb["author"]
        except Exception as exc:
            logger.warning("oEmbed also failed for %s: %s", url, exc)
            body_text = ""

    # ── 3. Link expansion: follow t.co → article ──────────────────────────────
    article_data = await _try_article_from_tweet(body_text, reel_id, cookie_str)
    if article_data:
        article_data.setdefault("metadata", {})
        article_data["metadata"]["via_tweet"] = url
        article_data["metadata"]["tweet_author"] = author_handle or author
        return article_data

    if not body_text:
        raise RuntimeError(
            "Could not retrieve tweet content. "
            "Add TWITTER_COOKIES in Settings (auth_token + ct0 from browser DevTools)."
        )

    title = f"Thread by @{author_handle or author}" if (author_handle or author) else "Twitter thread"
    return {
        "title": title,
        "body_text": body_text,
        "author": author,
        "published_at": None,
        "thumbnail_path": thumb_path,
        "word_count": len(body_text.split()),
        "metadata": {
            "author": author,
            "author_handle": author_handle,
            "tweet_count": tweet_count,
        },
    }
