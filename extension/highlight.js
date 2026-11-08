// Injected into the active tab when the popup opens (chrome.scripting, classic
// script). Outlines what's on screen — selected text, the Instagram post in
// view, or the page's main content — and shows a "Save this?" card with an
// editable note. Saving is done by background.js.
(() => {
  window.__scrollbase?.close(); // opened again: start fresh

  const SHORTCODE_RE = /\/(?:p|reels?|tv)\/([A-Za-z0-9_-]{5,})/;
  const MAX_TEXT = 100_000; // backend limit
  const ACCENT = '#b4f710';

  // ── Detection ──────────────────────────────────────────────────────────────

  const clean = s => (s || '').replace(/\n{3,}/g, '\n\n').trim();
  const meta = name =>
    document.querySelector(`meta[property="${name}"], meta[name="${name}"]`)?.content?.trim() || '';

  function nearestCenter(els) {
    const mid = innerHeight / 2;
    let best = null, bestDist = Infinity;
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight || !r.width) continue;
      const d = Math.abs((r.top + r.bottom) / 2 - mid);
      if (d < bestDist) { best = el; bestDist = d; }
    }
    return best;
  }

  function shortcodeIn(el) {
    for (const a of el.querySelectorAll('a[href]')) {
      const m = a.getAttribute('href').match(SHORTCODE_RE);
      if (m) return m[1];
    }
    return null;
  }

  function fromInstagram() {
    // Post and reel pages name the post in the URL (the reels feed updates it while scrolling).
    const fromUrl = location.pathname.match(SHORTCODE_RE)?.[1];
    const article = nearestCenter(document.querySelectorAll('article'));
    const el = article || nearestCenter(document.querySelectorAll('video'))?.parentElement;
    const shortcode = fromUrl || (article && shortcodeIn(article));
    if (!shortcode || !el) return null;
    return { kind: 'instagram', shortcode, el, title: 'Instagram post', text: el.innerText, note: '' };
  }

  // The page's main content: one <article>, else <main>, else the element holding the most paragraph text.
  function mainElement() {
    const hasText = el => el.innerText.trim().length > 200;
    const articles = [...document.querySelectorAll('article')].filter(hasText);
    if (articles.length) return articles.length === 1 ? articles[0] : nearestCenter(articles) || articles[0];
    const main = document.querySelector('main, [role="main"]');
    if (main && hasText(main)) return main;
    const byParent = new Map();
    for (const p of document.querySelectorAll('p')) {
      const len = p.innerText.trim().length;
      byParent.set(p.parentElement, (byParent.get(p.parentElement) || 0) + len);
    }
    let best = document.body, bestLen = 200;
    for (const [el, len] of byParent) if (len > bestLen) { best = el; bestLen = len; }
    return best;
  }

  // Article note starts as the page's own short description, else its first two sentences.
  function summaryOf(text) {
    const desc = meta('og:description') || meta('description');
    if (desc) return desc;
    const sentences = text.replace(/\s+/g, ' ').match(/[^.!?]+[.!?]+/g) || [text.slice(0, 200)];
    return sentences.slice(0, 2).join('').trim();
  }

  const pageTitle = () => meta('og:title') || document.title;

  function asQuote(text, el, range) {
    return { kind: 'quote', el, range, title: pageTitle(), text: clean(text), note: '' };
  }

  function detect() {
    const sel = getSelection();
    const selected = sel && !sel.isCollapsed ? sel.toString().trim() : '';
    if (selected.length >= 3) return asQuote(selected, null, sel.getRangeAt(0).cloneRange());
    if (/(^|\.)instagram\.com$/.test(location.hostname)) {
      const ig = fromInstagram();
      if (ig) return ig;
    }
    const el = mainElement();
    const text = clean(el.innerText);
    return { kind: 'article', el, title: pageTitle(), text, note: summaryOf(text) };
  }

  // What the user clicked in "Pick another" mode.
  function fromPicked(el) {
    if (/(^|\.)instagram\.com$/.test(location.hostname)) {
      const article = el.closest('article');
      const shortcode = article && shortcodeIn(article);
      if (shortcode) return { kind: 'instagram', shortcode, el: article, title: 'Instagram post', text: article.innerText, note: '' };
    }
    return asQuote(el.innerText, el, null);
  }

  // ── UI ─────────────────────────────────────────────────────────────────────

  const outline = document.createElement('div');
  Object.assign(outline.style, {
    position: 'fixed', zIndex: 2147483646, pointerEvents: 'none', borderRadius: '4px',
    outline: `2px solid ${ACCENT}`, boxShadow: '0 0 0 100vmax rgba(0,0,0,0.35)', transition: 'all 80ms',
  });

  const host = document.createElement('div');
  Object.assign(host.style, { position: 'fixed', zIndex: 2147483647, width: '320px' });
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `
    <style>
      * { box-sizing: border-box; margin: 0; font-family: 'Courier New', 'Lucida Console', monospace; }
      .card { background: #0d0d0d; color: #ccc; border: 1px solid #2a2a2a; padding: 12px; display: grid; gap: 8px;
              font-size: 12px; box-shadow: 0 8px 24px rgba(0,0,0,0.5); }
      .head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
      .q { color: #fff; font-weight: 700; font-size: 13px; }
      .kind { color: ${ACCENT}; font-size: 11px; text-transform: uppercase; }
      .title { color: #eee; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .preview { color: #888; font-size: 11px; max-height: 4.2em; overflow: hidden; white-space: pre-line; }
      textarea { background: #111; border: 1px solid #2a2a2a; color: #eee; padding: 6px 8px; font-size: 12px;
                 resize: vertical; min-height: 64px; width: 100%; }
      textarea:focus { outline: none; border-color: ${ACCENT}; }
      .row { display: flex; gap: 6px; align-items: center; }
      button { background: ${ACCENT}; color: #000; border: 0; padding: 6px 10px; font-weight: 700; cursor: pointer; font-size: 12px; }
      button.secondary { background: #1e1e1e; color: #ccc; }
      button.x { margin-left: auto; }
      button:disabled { opacity: 0.4; cursor: default; }
      .status { font-size: 11px; color: #777; min-height: 1em; }
      .ok { color: ${ACCENT}; } .err { color: #ff6b6b; }
    </style>
    <div class="card">
      <div class="head"><span class="q">Save this?</span><span class="kind"></span></div>
      <div class="title"></div>
      <div class="preview"></div>
      <textarea placeholder="Add a note (optional)"></textarea>
      <div class="row">
        <button class="save">Save</button>
        <button class="pick secondary">Pick another</button>
        <button class="x secondary" title="Close (Esc)">✕</button>
      </div>
      <div class="status"></div>
    </div>`;
  const $ = s => root.querySelector(s);

  let current = null;
  let picking = false;
  let hovered = null;

  function rectOf(item) {
    return item.range ? item.range.getBoundingClientRect() : item.el.getBoundingClientRect();
  }

  function place() {
    const target = picking ? hovered : current;
    if (target) {
      const r = target.getBoundingClientRect ? target.getBoundingClientRect() : rectOf(target);
      const pad = 4;
      Object.assign(outline.style, {
        top: `${r.top - pad}px`, left: `${r.left - pad}px`,
        width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px`,
      });
    }
    if (picking || !current) return;
    // Card below the item if there's room, else above, else pinned to the bottom of the screen.
    const r = rectOf(current);
    const h = host.offsetHeight || 220, w = 320, gap = 12;
    let top = r.bottom + gap;
    if (top + h > innerHeight) top = r.top - h - gap;
    if (top < gap) top = innerHeight - h - gap;
    const left = Math.min(Math.max(gap, r.left), innerWidth - w - gap);
    Object.assign(host.style, { top: `${top}px`, left: `${left}px` });
  }

  function status(text, cls = '') {
    $('.status').textContent = text;
    $('.status').className = `status ${cls}`;
  }

  function show(item) {
    current = item;
    const labels = { instagram: 'Instagram', article: 'Article', quote: 'Passage' };
    $('.kind').textContent = labels[item.kind];
    $('.title').textContent = item.title;
    $('.preview').textContent = item.kind === 'quote' ? `“${item.text.slice(0, 300)}”` : item.text.slice(0, 300);
    $('textarea').value = item.note;
    const empty = item.kind !== 'instagram' && !item.text;
    $('.save').disabled = empty;
    status(empty ? 'Nothing to save here — pick another element' : '');
    host.style.display = '';
    place();
  }

  // ── Pick another ───────────────────────────────────────────────────────────

  function onMove(e) {
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (!el || el === host || el === document.documentElement || el === document.body) return;
    hovered = el;
    place();
  }

  function onPickClick(e) {
    if (e.target === host) return;
    e.preventDefault();
    e.stopPropagation();
    if (hovered) show(fromPicked(hovered));
    stopPicking();
  }

  function startPicking() {
    picking = true;
    hovered = null;
    host.style.display = 'none';
    document.addEventListener('mousemove', onMove, true);
    document.addEventListener('click', onPickClick, true);
  }

  function stopPicking() {
    picking = false;
    document.removeEventListener('mousemove', onMove, true);
    document.removeEventListener('click', onPickClick, true);
    host.style.display = '';
    place();
  }

  // ── Wiring ─────────────────────────────────────────────────────────────────

  function onKey(e) {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    picking ? stopPicking() : close();
  }

  function close() {
    stopPicking();
    outline.remove();
    host.remove();
    removeEventListener('scroll', place, true);
    removeEventListener('resize', place);
    document.removeEventListener('keydown', onKey, true);
    delete window.__scrollbase;
  }

  $('.x').addEventListener('click', close);
  $('.pick').addEventListener('click', startPicking);
  $('.save').addEventListener('click', async () => {
    const { kind, shortcode, title, text } = current;
    const item = kind === 'instagram'
      ? { kind, shortcode, note: $('textarea').value.trim() }
      : { kind, url: location.href, title, text: text.slice(0, MAX_TEXT), note: $('textarea').value.trim() };
    $('.save').disabled = true;
    status(kind === 'instagram' ? 'Downloading post and uploading…' : 'Saving…');
    let res;
    try {
      res = await chrome.runtime.sendMessage({ type: 'scrollbase-save', item });
    } catch (e) {
      res = { ok: false, error: 'Extension was reloaded — refresh this page' };
    }
    if (!res?.ok) {
      $('.save').disabled = false;
      return status(res?.error || 'Save failed', 'err');
    }
    status(res.result === 'known' ? 'Already in your library' : 'Saved ✓', 'ok');
    setTimeout(close, 1200);
  });
  // Keep the page's own keyboard shortcuts (e.g. Instagram's) from firing while typing a note.
  host.addEventListener('keydown', e => { if (e.key !== 'Escape') e.stopPropagation(); });

  document.documentElement.append(outline, host);
  addEventListener('scroll', place, true);
  addEventListener('resize', place);
  document.addEventListener('keydown', onKey, true);
  window.__scrollbase = { close };
  show(detect());
})();
