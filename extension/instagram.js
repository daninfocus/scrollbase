// Instagram saved-feed access + media selection.
// Feed requests run inside an instagram.com tab (same origin → the user's session
// cookies are sent). Media files are plain CDN downloads done from the extension.

const IG_APP_ID = '936619743392459';

// Serialised into the instagram.com tab by chrome.scripting — must be self-contained.
async function fetchSavedPageInTab(maxId) {
  const url = '/api/v1/feed/saved/posts/' + (maxId ? `?max_id=${encodeURIComponent(maxId)}` : '');
  const r = await fetch(url, {
    credentials: 'include',
    headers: { 'X-IG-App-ID': '936619743392459', 'X-Requested-With': 'XMLHttpRequest' },
  });
  const text = await r.text();
  try { return { status: r.status, json: JSON.parse(text) }; }
  catch { return { status: r.status, json: null }; }
}

export async function fetchSavedPage(tabId, maxId) {
  const [res] = await chrome.scripting.executeScript({
    target: { tabId },
    func: fetchSavedPageInTab,
    args: [maxId ?? null],
  });
  const { status, json } = res.result;
  if (status === 429) throw Object.assign(new Error('Instagram rate limit'), { retryable: true });
  if (status === 401 || status === 403 || json?.message === 'login_required') {
    throw new Error('Not logged in to Instagram in this browser');
  }
  if (status !== 200 || !json) throw Object.assign(new Error(`Instagram returned HTTP ${status}`), { retryable: true });
  return {
    items: (json.items || []).map(i => i.media || i),
    nextMaxId: json.more_available ? json.next_max_id : null,
  };
}

// A shortcode is the post's numeric media id in base64 (URL alphabet). Private
// posts append extra characters after the first 11, which aren't part of the id.
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
export function shortcodeToId(code) {
  let id = 0n;
  for (const ch of code.slice(0, 11)) {
    const i = B64.indexOf(ch);
    if (i < 0) throw new Error(`Invalid shortcode: ${code}`);
    id = id * 64n + BigInt(i);
  }
  return id.toString();
}

async function fetchMediaInTab(mediaId) {
  const r = await fetch(`/api/v1/media/${mediaId}/info/`, {
    credentials: 'include',
    headers: { 'X-IG-App-ID': '936619743392459', 'X-Requested-With': 'XMLHttpRequest' },
  });
  const text = await r.text();
  try { return { status: r.status, json: JSON.parse(text) }; }
  catch { return { status: r.status, json: null }; }
}

// One post by shortcode, in the same shape as a saved-feed item.
export async function fetchMedia(tabId, shortcode) {
  const [res] = await chrome.scripting.executeScript({
    target: { tabId },
    func: fetchMediaInTab,
    args: [shortcodeToId(shortcode)],
  });
  const { status, json } = res.result;
  if (status === 401 || status === 403 || json?.message === 'login_required') {
    throw new Error('Not logged in to Instagram in this browser');
  }
  const item = json?.items?.[0];
  if (status !== 200 || !item) throw new Error(`Instagram returned HTTP ${status}`);
  return item;
}

// Smallest video that keeps on-screen text readable for OCR. The top version
// can be ~30 MB per reel; ~640px wide is usually a few MB.
export function pickVideo(versions, minWidth = 640) {
  const sorted = [...versions].sort((a, b) => a.width - b.width);
  return (sorted.find(v => v.width >= minWidth) || sorted[sorted.length - 1]).url;
}

// Largest image: photos are small and OCR benefits from resolution.
export function pickImage(candidates) {
  return [...candidates].sort((a, b) => b.width - a.width)[0].url;
}

// Small cover for the library grid.
export function pickThumb(candidates, minWidth = 320) {
  const sorted = [...candidates].sort((a, b) => a.width - b.width);
  return (sorted.find(c => c.width >= minWidth) || sorted[sorted.length - 1]).url;
}

function mediaFile(m) {
  return m.video_versions?.length
    ? { kind: 'video', url: pickVideo(m.video_versions) }
    : { kind: 'image', url: pickImage(m.image_versions2.candidates) };
}

const MEDIA_TYPES = { 1: 'photo', 2: 'reel', 8: 'carousel' };

// Turns one saved-feed item into what POST /ingest expects (minus the bytes).
export function toUpload(m) {
  const mediaType = MEDIA_TYPES[m.media_type];
  if (!mediaType) return null;
  const parts = mediaType === 'carousel' ? m.carousel_media || [] : [m];
  const cover = m.image_versions2?.candidates || parts[0]?.image_versions2?.candidates || [];
  return {
    meta: {
      shortcode: m.code,
      media_type: mediaType,
      author: m.user?.username ?? null,
      caption: m.caption?.text ?? null,
      taken_at: m.taken_at ?? null,
    },
    thumbUrl: cover.length ? pickThumb(cover) : null,
    files: parts.map(mediaFile),
  };
}
