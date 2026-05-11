// Injected into tab via executeScript. Returns extraction result or null.
(function () {
  const url  = location.href;

  // User selection always wins
  const sel = getSelection()?.toString().trim() || '';
  if (sel.split(/\s+/).length > 30) {
    return {
      title: _title(),
      body_text: sel,
      author: _metaAuthor(),
      thumbnail_url: _ogImage(),
      metadata: { domain: location.hostname, word_count: sel.split(/\s+/).length, selected: true },
    };
  }

  const container =
    // Platform-specific containers (Substack, Ghost, Medium, Beehiiv)
    document.querySelector('.available-content') ||
    document.querySelector('.gh-content') ||
    document.querySelector('.article-content') ||
    document.querySelector('.post-content') ||
    // Generic
    document.querySelector('article') ||
    document.querySelector('[role="main"]') ||
    document.querySelector('main') ||
    document.querySelector('.article-body, .entry-content, .content-body') ||
    document.body;

  // Clone so we can strip noise without touching the live DOM
  const clone = container.cloneNode(true);
  clone.querySelectorAll('script,style,nav,header,footer,aside,figure,[aria-hidden="true"]').forEach(el => el.remove());

  const body_text = clone.innerText.replace(/\n{3,}/g, '\n\n').trim().slice(0, 30000);

  // Too short for full article — return title-only so the backend can still enrich
  if (body_text.split(/\s+/).length < 20) {
    return {
      title: _title(),
      body_text: '',
      author: _metaAuthor(),
      thumbnail_url: _ogImage(),
      metadata: { domain: location.hostname, word_count: 0, title_only: true },
    };
  }

  return {
    title: _title(),
    body_text,
    author: _metaAuthor(),
    thumbnail_url: _ogImage(),
    metadata: { domain: location.hostname, word_count: body_text.split(/\s+/).length },
  };

  function _title() {
    return document.querySelector('meta[property="og:title"]')?.content ||
           document.querySelector('h1')?.innerText.trim() ||
           document.title.replace(/\s*[|·–—-].*$/, '').trim() ||
           url;
  }
  function _metaAuthor() {
    return document.querySelector('meta[name="author"]')?.content ||
           document.querySelector('[rel="author"]')?.innerText.trim() ||
           null;
  }
  function _ogImage() {
    return document.querySelector('meta[property="og:image"]')?.content || null;
  }
})();
