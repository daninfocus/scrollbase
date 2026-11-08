// Handles "Save" from the highlight card (highlight.js). The card runs inside the
// web page, so it can't reach the backend itself (page CORS) and the popup is
// already closed by the time the user clicks — the service worker does the calls.

import { fetchMedia, toUpload } from './instagram.js';
import { savePage, uploadPost } from './backend.js';

async function save(msg, tabId) {
  if (msg.kind === 'instagram') {
    const u = toUpload(await fetchMedia(tabId, msg.shortcode));
    if (!u) throw new Error('This post type can’t be saved');
    u.meta.note = msg.note || null;
    return uploadPost(u);
  }
  const { kind, url, title, text, note } = msg;
  return savePage({ kind, url, title, text, note: note || null });
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.type !== 'scrollbase-save') return;
  save(msg.item, sender.tab.id)
    .then(result => reply({ ok: true, result }))
    .catch(e => reply({ ok: false, error: e.message === 'Failed to fetch' ? 'Backend unreachable' : e.message }));
  return true; // reply asynchronously
});
