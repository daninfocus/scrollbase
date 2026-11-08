import { getSettings, health } from './backend.js';

const $ = id => document.getElementById(id);

function show(text, cls = 'muted') {
  $('msg').textContent = text;
  $('msg').className = cls;
}

// Opening the popup outlines what's on screen in the active tab and shows the
// save card there (highlight.js). The card lives in the page because the popup
// closes as soon as the user clicks the page.
(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['highlight.js'] });
    $('page-msg').textContent = 'Save card shown on the page ↙';
  } catch {
    $('page-msg').textContent = 'This page can’t be saved (browser or store page).';
  }
})();

getSettings().then(s => {
  $('url').value = s.url;
  $('key').value = s.apiKey;
});

$('save').addEventListener('click', async () => {
  const url = $('url').value.trim().replace(/\/$/, '');
  let origin;
  try { origin = new URL(url).origin; } catch { return show('Invalid URL', 'err'); }

  // Host access to the backend lets requests skip CORS preflight.
  const granted = await chrome.permissions.request({ origins: [`${origin}/*`] });
  if (!granted) return show('Permission needed to reach the backend', 'err');

  await chrome.storage.sync.set({ scrollbaseUrl: url, apiKey: $('key').value.trim() });
  show('Testing…');
  try {
    await health();
    show('Connected ✓', 'ok');
  } catch (e) {
    show(e.message === 'Failed to fetch' ? 'Backend unreachable' : e.message, 'err');
  }
});

$('open-sync').addEventListener('click', async () => {
  const syncUrl = chrome.runtime.getURL('sync.html');
  // Reuse an open sync tab so two syncs never run at once.
  const [existing] = await chrome.runtime.getContexts({ contextTypes: ['TAB'], documentUrls: [syncUrl] });
  if (existing) await chrome.tabs.update(existing.tabId, { active: true });
  else await chrome.tabs.create({ url: syncUrl });
  window.close();
});
