// Injected into tab. Extracts caption and author from an Instagram reel/post.
// Strategy: JSON-LD (SSR'd, stable) → og: meta tags (SSR'd, stable) → semantic DOM fallback.
// Never uses obfuscated CSS class names — Instagram rotates those on every deploy.
(function () {

  // ── 1. JSON-LD structured data ────────────────────────────────────────────
  // Instagram server-renders a VideoObject or ImageObject with description + author.
  let caption = '', jsonAuthor = null, jsonThumb = null;
  try {
    for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
      const items = [].concat(JSON.parse(s.textContent));
      for (const item of items) {
        if (item.description || item.name) {
          caption    = item.description || item.name || '';
          jsonThumb  = item.thumbnailUrl || (Array.isArray(item.image) ? item.image[0] : item.image) || null;
          jsonAuthor = item.author?.alternateName || item.author?.identifier || item.author?.name || null;
          break;
        }
      }
      if (caption) break;
    }
  } catch (_) {}

  // ── 2. og:description (SSR'd — survives class-name rotations) ────────────
  if (!caption) {
    let ogDesc = document.querySelector('meta[property="og:description"]')?.content || '';
    // Instagram formats og:description as one of:
    //   "123 Likes, 45 Comments - @handle on Instagram: \"actual caption\""
    //   "actual caption"
    const split = ogDesc.indexOf(': "');
    if (split !== -1) ogDesc = ogDesc.slice(split + 3).replace(/"$/, '').trim();
    caption = ogDesc;
  }

  // ── 3. Semantic DOM fallback (no class names) ─────────────────────────────
  if (!caption) {
    for (const sel of ['article h1', 'main h1', 'h1']) {
      const text = document.querySelector(sel)?.innerText?.trim();
      if (text && text.length > 10 && !/log in|sign up/i.test(text)) {
        caption = text;
        break;
      }
    }
  }

  // ── Handle / author ───────────────────────────────────────────────────────
  // URL path: /reel/{id}/ or /{handle}/reel/{id}/ or /{handle}/p/{id}/
  const urlParts = location.pathname.split('/').filter(Boolean);
  const reservedSegments = new Set(['reel', 'p', 'tv', 'stories', 'reels']);
  const handleFromUrl = urlParts.find(p => !reservedSegments.has(p) && /^[\w.]+$/.test(p)) || null;

  // og:title: "username on Instagram" or "username (@handle) • Instagram"
  const ogTitle = document.querySelector('meta[property="og:title"]')?.content || '';
  const handleFromTitle = ogTitle.match(/@([\w.]+)/)?.[1]
    || ogTitle.match(/^([\w.]+)\s+(?:\(@[\w.]+\)\s+)?(?:on|•)\s+Instagram/i)?.[1]
    || null;

  const handle = (jsonAuthor || '').replace('@', '') || handleFromUrl || handleFromTitle || null;

  const thumbnail_url = jsonThumb
    || document.querySelector('meta[property="og:image"]')?.content
    || null;

  const title = caption.slice(0, 120).trim() || (handle ? `@${handle}'s reel` : 'Instagram reel');
  const author = handle || 'unknown';

  return {
    title,
    body_text: caption || title,
    author,
    thumbnail_url,
    metadata: { author_handle: handle, has_captions: false },
  };
})();
