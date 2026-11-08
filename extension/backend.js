// Calls to the user's Scrollbase backend. The popup grants host permission for
// its origin, so these requests skip CORS preflight (which the API-key
// middleware would reject).

export async function getSettings() {
  const r = await chrome.storage.sync.get(['scrollbaseUrl', 'apiKey']);
  return {
    url: (r.scrollbaseUrl || '').trim().replace(/\/$/, ''),
    apiKey: r.apiKey || '',
  };
}

async function call(path, init = {}) {
  const { url, apiKey } = await getSettings();
  if (!url) throw new Error('Set your Scrollbase URL in the extension popup');
  const headers = { ...(init.headers || {}) };
  if (apiKey) headers['X-API-Key'] = apiKey;
  return fetch(url + path, { ...init, headers });
}

export async function health() {
  const r = await call('/health');
  if (r.status === 401) throw new Error('Wrong API key');
  if (!r.ok) throw new Error(`Backend returned HTTP ${r.status}`);
}

export async function checkKnown(shortcodes) {
  if (!shortcodes.length) return [];
  const r = await call('/ingest/known', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ shortcodes }),
  });
  if (!r.ok) throw new Error(`Scrollbase /ingest/known returned HTTP ${r.status}`);
  return (await r.json()).known;
}

// Returns 'uploaded', or 'known' if the backend already had it.
export async function upload(form) {
  const r = await call('/ingest', { method: 'POST', body: form });
  if (r.status === 409) return 'known';
  if (!r.ok) throw new Error(`upload HTTP ${r.status}: ${(await r.text()).slice(0, 120)}`);
  return 'uploaded';
}

const EXT = { 'video/mp4': 'mp4', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

async function download(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`media download HTTP ${r.status}`);
  return r.blob();
}

// Downloads an Instagram post's media (see instagram.js toUpload) and uploads it.
export async function uploadPost(u) {
  if (!u.thumbUrl) throw new Error('post has no cover image');
  const form = new FormData();
  form.append('meta', JSON.stringify(u.meta));
  form.append('thumbnail', await download(u.thumbUrl), 'thumb.jpg');
  for (const [i, f] of u.files.entries()) {
    const blob = await download(f.url);
    const ext = EXT[blob.type] || (f.kind === 'video' ? 'mp4' : 'jpg');
    form.append('files', blob, `${String(i).padStart(2, '0')}.${ext}`);
  }
  return upload(form);
}

// Saves a web page or passage. Returns 'uploaded', or 'known' if already saved.
export async function savePage(page) {
  const r = await call('/ingest/page', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(page),
  });
  if (r.status === 409) return 'known';
  if (!r.ok) throw new Error(`save HTTP ${r.status}: ${(await r.text()).slice(0, 120)}`);
  return 'uploaded';
}
