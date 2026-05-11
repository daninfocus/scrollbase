"""
Entity enrichment via DuckDuckGo Instant Answer API.

After categorisation, each enrichable entity (song, book, movie, brand, game…)
gets a canonical link attached — e.g. a song gets its Spotify URL, a book its
Goodreads URL. No API key required.

Limitation: DDG Instant Answers cover well-known entities reliably; obscure or
very new items may return no preferred-domain link and are kept as-is.
"""
import json
import logging
from uuid import UUID

import asyncpg
import httpx

logger = logging.getLogger(__name__)

_DDG_URL = "https://api.duckduckgo.com/"

_ENRICHABLE = {"song", "artist", "album", "book", "movie", "brand", "product", "game"}

# (query suffix to bias DDG towards the right service, preferred domains in priority order)
_STRATEGIES: dict[str, tuple[str, list[str]]] = {
    "song":    ("{name} {artist} spotify",          ["open.spotify.com", "music.apple.com", "soundcloud.com"]),
    "artist":  ("{name} artist spotify",            ["open.spotify.com", "music.apple.com"]),
    "album":   ("{name} {artist} album spotify",    ["open.spotify.com", "music.apple.com"]),
    "book":    ("{name} {author} book goodreads",   ["goodreads.com", "amazon.com/dp"]),
    "movie":   ("{name} {year} film imdb",          ["imdb.com/title"]),
    "brand":   ("{name} buy",                       ["amazon.com/dp", "amazon.co.uk/dp"]),
    "product": ("{name} buy",                       ["amazon.com/dp", "amazon.co.uk/dp"]),
    "game":    ("{name} steam game",                ["store.steampowered.com/app"]),
}


def _build_query(entity_type: str, entity: dict) -> str:
    template, _ = _STRATEGIES.get(entity_type, _STRATEGIES["brand"])
    return template.format(
        name=entity.get("name", ""),
        artist=entity.get("artist", ""),
        author=entity.get("author", ""),
        year=entity.get("year", ""),
    ).strip()


def _extract_urls(data: dict) -> list[str]:
    """Collect all non-DDG URLs from an Instant Answer response."""
    urls: list[str] = []

    for r in data.get("Results", []):
        u = r.get("FirstURL", "")
        if u and "duckduckgo.com" not in u:
            urls.append(u)

    abstract = data.get("AbstractURL", "")
    if abstract:
        urls.append(abstract)

    for topic in data.get("RelatedTopics", []):
        # Topics can be nested (topic groups)
        if "Topics" in topic:
            for sub in topic["Topics"]:
                u = sub.get("FirstURL", "")
                if u and "duckduckgo.com" not in u:
                    urls.append(u)
        else:
            u = topic.get("FirstURL", "")
            if u and "duckduckgo.com" not in u:
                urls.append(u)

    return urls


def _pick_link(urls: list[str], preferred: list[str]) -> str | None:
    for domain in preferred:
        for url in urls:
            if domain in url:
                return url
    return None


async def enrich(reel_uuid: UUID, entities: list[dict], pool: asyncpg.Pool) -> None:
    if not entities:
        return

    enriched: list[dict] = []

    async with httpx.AsyncClient(timeout=8, headers={"User-Agent": "Scrollbase/2.0"}) as client:
        for entity in entities:
            entity_type = entity.get("type", "other")

            if entity_type not in _ENRICHABLE:
                enriched.append(entity)
                continue

            strategy_key = entity_type if entity_type in _STRATEGIES else "brand"
            query = _build_query(strategy_key, entity)
            _, preferred = _STRATEGIES[strategy_key]

            try:
                resp = await client.get(
                    _DDG_URL,
                    params={"q": query, "format": "json", "no_html": "1", "skip_disambig": "1"},
                )
                resp.raise_for_status()
                urls = _extract_urls(resp.json())
                link = _pick_link(urls, preferred)

                if link:
                    enriched.append({**entity, "link": link})
                    logger.info("Enriched '%s' → %s", entity.get("name"), link)
                else:
                    enriched.append(entity)

            except Exception as exc:
                logger.warning("Enrichment failed for '%s': %s", entity.get("name"), exc)
                enriched.append(entity)

    async with pool.acquire() as conn:
        await conn.execute(
            "UPDATE reels SET entities = $2::jsonb WHERE id = $1",
            reel_uuid,
            json.dumps(enriched),
        )
    logger.info("Enrichment done for reel %s (%d entities)", reel_uuid, len(enriched))
