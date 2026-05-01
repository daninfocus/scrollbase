/**
 * Injected into the active tab to extract content.
 * Returns {url, title, body_text, author, source_type} or null.
 *
 * Priority:
 *  1. User text selection (if substantial) — always wins, any site
 *  2. X Article DOM extraction
 *  3. X Tweet DOM extraction
 *  4. Generic article/main extraction
 */
(function () {
  const url = window.location.href;
  const host = window.location.hostname.replace(/^www\./, '');

  // ── 1. Selected text wins on every site ──────────────────────────────────
  const sel = window.getSelection()?.toString().trim() || '';
  if (sel.split(/\s+/).length > 30) {
    const ogTitle = document.querySelector('meta[property="og:title"]')?.getAttribute('content');
    const h1 = document.querySelector('h1');
    const title = ogTitle || h1?.innerText.trim()
      || document.title.replace(/ [|·–—-].*$/, '').trim()
      || url;

    const authorEl = document.querySelector('[data-testid="User-Name"]');
    const author = document.querySelector('meta[name="author"]')?.getAttribute('content')
      || authorEl?.querySelector('span')?.innerText.trim()
      || document.querySelector('[rel="author"]')?.innerText.trim()
      || '';

    // Keep source_type as article even on x.com when user selected text —
    // they're clipping an article/thread body, not a raw tweet
    return { url, title, body_text: sel, author, source_type: 'article' };
  }

  // ── 2. X / Twitter auto-extraction ───────────────────────────────────────
  if (host === 'x.com' || host === 'twitter.com') {
    const isArticle = /\/i\/article\//.test(url);
    const isTweet   = /\/status\/\d+/.test(url);

    if (isArticle) {
      const h1 = document.querySelector('h1');
      const title = h1?.innerText.trim()
        || document.title.replace(/ [|·–—-].*$/, '').trim()
        || 'X Article';

      const authorEl = document.querySelector('[data-testid="User-Name"]');
      const author = authorEl?.querySelector('span')?.innerText.trim() || '';

      const main = document.querySelector('[data-testid="primaryColumn"]')
        || document.querySelector('main')
        || document.body;

      const els = main.querySelectorAll('p, h1, h2, h3, h4, h5, li, blockquote');
      let body_text = Array.from(els)
        .map(el => el.innerText.trim())
        .filter(t => t.length > 0)
        .join('\n\n');

      if (body_text.split(/\s+/).length < 30) {
        body_text = main.innerText.trim().slice(0, 20000);
      }

      return { url, title, body_text, author, source_type: 'article' };
    }

    if (isTweet) {
      // Only grab the focal tweet (first tweetText), not replies
      const focalText = document.querySelector('[data-testid="tweetText"]');
      if (!focalText) return null;

      const userNameEl = document.querySelector('[data-testid="User-Name"]');
      const name   = userNameEl?.querySelector('span')?.innerText.trim() || '';
      const handle = (userNameEl?.querySelector('a')?.href || '').split('/').pop() || '';
      const title  = handle ? `Thread by @${handle}` : name ? `Thread by ${name}` : 'X Thread';

      // Collect thread tweets from the same author only (skip replies from others)
      const allTexts = Array.from(document.querySelectorAll('[data-testid="tweetText"]'));
      const body_text = allTexts.slice(0, 10).map(el => el.innerText.trim()).join('\n\n---\n\n');

      return { url, title, body_text, author: name, source_type: 'tweet_thread' };
    }

    return null;
  }

  // ── 3. Generic page ───────────────────────────────────────────────────────
  const container = document.querySelector('article')
    || document.querySelector('[role="main"]')
    || document.querySelector('main')
    || document.querySelector('.post-content, .article-body, .entry-content, .content-body');

  let body_text = '';
  if (container) {
    const els = container.querySelectorAll('p, h1, h2, h3, h4, h5, li, blockquote');
    body_text = Array.from(els)
      .map(el => el.innerText.trim())
      .filter(t => t.length > 10)
      .join('\n\n');
  }

  if (body_text.split(/\s+/).length < 30) {
    body_text = (container || document.body).innerText.trim().slice(0, 20000);
  }

  const ogTitle = document.querySelector('meta[property="og:title"]')?.getAttribute('content');
  const title = ogTitle || document.title || url;
  const author = document.querySelector('meta[name="author"]')?.getAttribute('content')
    || document.querySelector('[rel="author"]')?.innerText.trim()
    || '';

  return { url, title, body_text, author, source_type: 'article' };
})();
