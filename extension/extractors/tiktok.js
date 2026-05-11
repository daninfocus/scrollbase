// Injected into tab. Extracts caption and author from a TikTok video page.
// Strategy: JSON-LD → data-e2e attributes (TikTok-stable) → og: meta tags.
(function () {

  // ── 1. JSON-LD structured data ────────────────────────────────────────────
  let caption = '', jsonAuthor = null, jsonThumb = null;
  try {
    for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
      const items = [].concat(JSON.parse(s.textContent));
      for (const item of items) {
        if (item['@type'] === 'VideoObject' || item.description) {
          caption    = item.description || item.name || '';
          jsonThumb  = item.thumbnailUrl || null;
          jsonAuthor = item.author?.name || item.creator?.name || item.creator?.identifier || null;
          break;
        }
      }
      if (caption) break;
    }
  } catch (_) {}

  // ── 2. data-e2e attributes (TikTok maintains these for automation) ────────
  if (!caption) {
    const el =
      document.querySelector('[data-e2e="browse-video-desc"]') ||
      document.querySelector('[data-e2e="video-desc"]') ||
      document.querySelector('[data-e2e="search-card-desc"]');
    caption = el?.innerText?.trim() || '';
  }

  // ── 3. og:description / meta description ──────────────────────────────────
  if (!caption) {
    caption =
      document.querySelector('meta[property="og:description"]')?.content ||
      document.querySelector('meta[name="description"]')?.content ||
      '';
  }

  // ── Handle from URL: /@handle/video/... ───────────────────────────────────
  const handleFromUrl = location.pathname.match(/^\/@([^/]+)\//)?.[1] || null;

  const authorEl =
    document.querySelector('[data-e2e="browse-username"]') ||
    document.querySelector('[data-e2e="video-author-uniqueid"]') ||
    document.querySelector('[data-e2e="user-title"]');
  const handle = authorEl?.innerText?.trim().replace(/^@/, '') || jsonAuthor || handleFromUrl || null;

  const thumbnail_url = jsonThumb
    || document.querySelector('meta[property="og:image"]')?.content
    || null;

  const title = caption.slice(0, 120).trim() || (handle ? `@${handle} on TikTok` : 'TikTok video');
  const author = handle || 'unknown';

  return {
    title,
    body_text: caption || title,
    author,
    thumbnail_url,
    metadata: { author_handle: handle, has_captions: false },
  };
})();
