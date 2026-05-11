const urlEl = document.getElementById('url');
const keyEl = document.getElementById('key');
const statusEl = document.getElementById('status');

// Load saved settings
chrome.storage.sync.get(['scrollbaseUrl', 'apiKey'], r => {
  urlEl.value = r.scrollbaseUrl || '';
  keyEl.value = r.apiKey || '';
});

document.getElementById('btn-save').addEventListener('click', () => {
  const url = urlEl.value.trim().replace(/\/$/, '');
  const key = keyEl.value.trim();
  chrome.storage.sync.set({ scrollbaseUrl: url, apiKey: key }, () => {
    showStatus('Saved.', 'ok');
  });
});

document.getElementById('btn-test').addEventListener('click', async () => {
  const url = urlEl.value.trim().replace(/\/$/, '');
  if (!url) { showStatus('Enter a URL first.', 'fail'); return; }

  showStatus('Testing…', '');
  try {
    const resp = await fetch(`${url}/health`, { signal: AbortSignal.timeout(5000) });
    if (resp.ok) {
      showStatus('Connected ✓', 'ok');
    } else {
      showStatus(`Responded with ${resp.status}`, 'fail');
    }
  } catch (e) {
    showStatus(`Failed: ${e.message}`, 'fail');
  }
});

function showStatus(msg, cls) {
  statusEl.textContent = msg;
  statusEl.className = cls;
  statusEl.style.display = 'block';
}
