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
