const SOURCE_LABELS = {
  article:      'Article',
  tweet_thread: 'X Thread',
  reddit:       'Reddit',
  reel:         'Reel',
};

let extractedData = null;

// ── DOM refs ─────────────────────────────────────────────────────────────────
const $ = id => document.getElementById(id);

function show(stateId) {
  ['loading', 'unsupported', 'error', 'preview', 'saved'].forEach(s => {
    $(`state-${s}`).style.display = s === stateId ? (stateId === 'preview' || stateId === 'saved' ? 'block' : 'block') : 'none';
  });
}

// ── Settings ─────────────────────────────────────────────────────────────────
async function getApiUrl() {
  return new Promise(resolve => {
    chrome.storage.local.get(['apiUrl'], r => resolve(r.apiUrl || 'http://localhost:3000'));
  });
}

$('settings-toggle').addEventListener('click', () => {
  const panel = $('settings-panel');
  panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
});

$('api-url').addEventListener('change', () => {
  const val = $('api-url').value.trim().replace(/\/$/, '');
  chrome.storage.local.set({ apiUrl: val });
});

// ── Extract ───────────────────────────────────────────────────────────────────
async function extract() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  let result;
  try {
    const [{ result: r }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['extract.js'],
    });
    result = r;
  } catch (e) {
    show('error');
    $('error-msg').textContent = `Could not read page: ${e.message}`;
    return;
  }

  if (!result || !result.body_text || result.body_text.split(' ').length < 10) {
    show('unsupported');
    return;
  }

  extractedData = result;

  // Update source badge
  $('source-label').textContent = SOURCE_LABELS[result.source_type] || result.source_type;

  // Fill preview
  $('preview-title').textContent = result.title || '(no title)';
  const words = result.body_text.split(/\s+/).length;
  $('preview-body').textContent = result.body_text.slice(0, 200) + (result.body_text.length > 200 ? '…' : '');
  $('word-count').textContent = `${words.toLocaleString()} words`;

  show('preview');
}

// ── Save ──────────────────────────────────────────────────────────────────────
$('btn-save').addEventListener('click', async () => {
  if (!extractedData) return;

  $('btn-save').disabled = true;
  $('btn-save').textContent = 'saving…';

  const apiUrl = await getApiUrl();

  try {
    const resp = await fetch(`${apiUrl}/ingest/direct`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(extractedData),
    });

    if (!resp.ok) {
      const txt = await resp.text();
      throw new Error(`API ${resp.status}: ${txt.slice(0, 120)}`);
    }

    const words = extractedData.body_text.split(/\s+/).length;
    $('saved-words').textContent = `${words.toLocaleString()} words queued for processing`;
    show('saved');
  } catch (e) {
    show('error');
    $('error-msg').textContent = e.message;
    $('btn-save').disabled = false;
    $('btn-save').textContent = '▶ save to scrollbase';
  }
});

// ── Init ──────────────────────────────────────────────────────────────────────
(async () => {
  const apiUrl = await getApiUrl();
  $('api-url').value = apiUrl;
  await extract();
})();
