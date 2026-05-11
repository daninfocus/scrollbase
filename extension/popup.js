import { detectSource, VIDEO_SOURCES, SOURCE_LABELS } from './extractors/detect.js';

// ── Constants ─────────────────────────────────────────────────────────────────
const EXTRACT_TIMEOUT_MS  = 7_000;
const FETCH_TIMEOUT_TEXT  = 15_000;
const FETCH_TIMEOUT_AUDIO = 90_000;
const MAX_RECORDING_MS    = 300_000; // 5 min hard cap
const STALE_SESSION_GRACE = 10_000;  // allow 10s past hard cap before treating as stale

// ── State ─────────────────────────────────────────────────────────────────────
const $ = id => document.getElementById(id);
let currentTab    = null;
let currentSource = null;
let extracted     = null;
let timerInterval = null;
let isSending     = false;

// ── Global error boundary ─────────────────────────────────────────────────────
window.addEventListener('error', e => showError(`Unexpected error: ${e.message}`));
window.addEventListener('unhandledrejection', e => {
  showError(`Unexpected error: ${e.reason?.message ?? String(e.reason)}`);
});

// ── Utilities ─────────────────────────────────────────────────────────────────
function show(stateId) {
  document.querySelectorAll('[data-state]').forEach(el => {
    el.style.display = el.dataset.state === stateId ? 'block' : 'none';
  });
}

function withTimeout(promise, ms, msg) {
  return Promise.race([
    promise,
    new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms)),
  ]);
}

function classifyError(e) {
  const m = e.message || '';
  if (e.name === 'TimeoutError' || e.name === 'AbortError' || m.includes('timed out'))
    return 'Connection timed out — is Scrollbase running?';
  if (m.includes('Failed to fetch') || m.includes('NetworkError') || m.includes('ERR_'))
    return 'Cannot reach Scrollbase — check the URL in settings';
  if (m.startsWith('401')) return 'Invalid API key — check settings';
  if (m.startsWith('403')) return 'Access denied — check API key';
  if (/^4\d\d/.test(m))   return `Scrollbase rejected the request (${m})`;
  if (/^5\d\d/.test(m))   return `Scrollbase server error (${m})`;
  return m || 'Unknown error';
}

// ── Settings ──────────────────────────────────────────────────────────────────
async function getSettings() {
  return new Promise(resolve => {
    chrome.storage.sync.get(['scrollbaseUrl', 'apiKey'], r => {
      resolve({
        url:    (r.scrollbaseUrl || '').trim().replace(/\/$/, '') || null,
        apiKey: r.apiKey || '',
      });
    });
  });
}

// ── Extraction ────────────────────────────────────────────────────────────────
async function extractContent(tabId, source) {
  const run = file => withTimeout(
    chrome.scripting.executeScript({ target: { tabId }, files: [file] })
      .then(([{ result }]) => result),
    EXTRACT_TIMEOUT_MS,
    'Extraction timed out — page may still be loading. Try again.',
  );

  // Primary extractor
  try {
    const result = await run(`extractors/${source}.js`);
    if (result?.body_text || result?.title) return result;
  } catch (e) {
    if (e.message.includes('timed out')) throw e;
    // Injection blocked (CSP, permission) — fall through
  }

  // Fallback: generic article extraction for non-video sources
  if (!VIDEO_SOURCES.has(source)) {
    try {
      const result = await run('extractors/article.js');
      if (result?.body_text || result?.title) {
        return { ...result, _fallback: true };
      }
    } catch (_) {}
  }

  return null;
}

// ── Init ──────────────────────────────────────────────────────────────────────
async function init() {
  const { url } = await getSettings();
  if (!url) { show('not-configured'); return; }

  [currentTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!currentTab?.url?.startsWith('http')) { show('unsupported'); return; }

  // ── Stale session cleanup ─────────────────────────────────────────────────
  const { recordingSession } = await chrome.storage.session.get('recordingSession');
  if (recordingSession) {
    const age = Date.now() - recordingSession.startedAt;
    if (age > MAX_RECORDING_MS + STALE_SESSION_GRACE) {
      await chrome.storage.session.remove(['recordingSession', 'savedExtracted', 'audioReady']);
    } else if (recordingSession.tabId === currentTab.id) {
      // Valid active session — resume recording UI
      const { savedExtracted: se } = await chrome.storage.session.get('savedExtracted');
      extracted     = se || null;
      currentSource = detectSource(currentTab.url);
      updateBadge(currentSource);
      startTimer(recordingSession.startedAt);
      show('recording');
      return;
    }
    // Session belongs to a different tab — ignore it, continue normal flow
  }

  // ── Pending audio ready to send ───────────────────────────────────────────
  const { audioReady } = await chrome.storage.session.get('audioReady');
  if (audioReady) {
    const { savedExtracted: se } = await chrome.storage.session.get('savedExtracted');
    extracted     = se || null;
    currentSource = detectSource(currentTab.url);
    updateBadge(currentSource);
    await chrome.storage.session.remove(['audioReady', 'savedExtracted']);
    await sendToScrollbase(audioReady.base64, audioReady.format);
    return;
  }

  // ── Normal flow ───────────────────────────────────────────────────────────
  show('loading');
  currentSource = detectSource(currentTab.url);
  if (!currentSource) { show('unsupported'); return; }
  updateBadge(currentSource);

  try {
    extracted = await extractContent(currentTab.id, currentSource);
  } catch (e) {
    showError(e.message, false, true); // show retry-extract button
    return;
  }

  const isVideo   = VIDEO_SOURCES.has(currentSource);
  const needAudio = isVideo && !extracted?.metadata?.has_captions;

  if (needAudio) {
    $('preview-title-v').textContent = extracted?.title || currentTab.title || '(no title)';
    show('ready-video');
    return;
  }

  if (!extracted?.body_text && !extracted?.title) {
    show('unsupported');
    return;
  }

  const words = (extracted.body_text || '').split(/\s+/).filter(Boolean).length;
  $('preview-title').textContent = extracted.title || currentTab.title || '(no title)';
  $('preview-body').textContent  = (extracted.body_text || '').slice(0, 200) +
                                   ((extracted.body_text || '').length > 200 ? '…' : '');
  $('word-count').textContent    = `${words.toLocaleString()} words${extracted._fallback ? ' (generic extraction)' : ''}`;
  show('ready-text');
}

function updateBadge(source) {
  $('source-badge').textContent = SOURCE_LABELS[source] || source || 'detecting…';
}

// ── Recording ─────────────────────────────────────────────────────────────────
async function startRecording() {
  show('loading');
  try {
    const resp = await chrome.runtime.sendMessage({ action: 'startRecording', tabId: currentTab.id });
    if (resp?.error) throw new Error(resp.error);
    await chrome.storage.session.set({ savedExtracted: extracted });
    startTimer(resp.startedAt);
    show('recording');
  } catch (e) {
    showError(`Could not start recording: ${e.message}`);
  }
}

function startTimer(startedAt) {
  clearInterval(timerInterval);
  const update = () => {
    const elapsed = Date.now() - startedAt;
    const s = Math.floor(elapsed / 1000);
    $('rec-time').textContent    = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    $('rec-warning').style.display = elapsed >= 270_000 ? 'block' : 'none';
    if (elapsed >= MAX_RECORDING_MS && timerInterval) stopRecording();
  };
  update();
  timerInterval = setInterval(update, 1000);
}

async function stopRecording() {
  clearInterval(timerInterval);
  timerInterval = null;
  show('sending');
  await chrome.runtime.sendMessage({ action: 'stopRecording' });
  listenForAudio();
}

function listenForAudio() {
  // Check immediately — offscreen may have already written the result
  chrome.storage.session.get('audioReady', ({ audioReady }) => {
    if (audioReady) {
      chrome.storage.session.remove(['audioReady', 'savedExtracted']);
      sendToScrollbase(audioReady.base64, audioReady.format);
      return;
    }

    // Not ready yet — register a one-shot listener
    let timeoutId;

    function handler(changes) {
      if (!changes.audioReady) return;
      chrome.storage.session.onChanged.removeListener(handler);
      clearTimeout(timeoutId);
      const audio = changes.audioReady.newValue;
      if (!audio) { showError('Recording produced no audio.'); return; }
      chrome.storage.session.remove(['audioReady', 'savedExtracted'])
        .then(() => sendToScrollbase(audio.base64, audio.format));
    }

    chrome.storage.session.onChanged.addListener(handler);

    timeoutId = setTimeout(() => {
      chrome.storage.session.onChanged.removeListener(handler);
      showError('Recording timed out — no audio received. Try again.');
    }, 30_000);
  });
}

// ── Send ──────────────────────────────────────────────────────────────────────
async function sendToScrollbase(audioBase64 = null, audioFormat = 'webm') {
  if (isSending) return;
  isSending = true;
  show('sending');

  const { url, apiKey } = await getSettings();
  const payload = {
    url:           currentTab.url,
    source_type:   currentSource,
    title:         extracted?.title         || null,
    body_text:     extracted?.body_text     || null,
    author:        extracted?.author        || null,
    thumbnail_url: extracted?.thumbnail_url || null,
    metadata:      extracted?.metadata      || {},
  };
  if (audioBase64) { payload.audio_base64 = audioBase64; payload.audio_format = audioFormat; }

  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers['X-API-Key'] = apiKey;

  try {
    const resp = await fetch(`${url}/ingest/content`, {
      method:  'POST',
      headers,
      body:    JSON.stringify(payload),
      signal:  AbortSignal.timeout(audioBase64 ? FETCH_TIMEOUT_AUDIO : FETCH_TIMEOUT_TEXT),
    });
    if (!resp.ok) {
      const txt = await resp.text().catch(() => '');
      throw new Error(`${resp.status}: ${txt.slice(0, 200)}`);
    }
    await chrome.storage.local.remove('failedPayload');
    show('success');
    $('success-title').textContent = extracted?.title || currentTab?.title || '';
  } catch (e) {
    await chrome.storage.local.set({
      failedPayload: { payload, timestamp: Date.now() },
    });
    showError(classifyError(e), true);
  } finally {
    isSending = false;
  }
}

// ── Error ─────────────────────────────────────────────────────────────────────
function showError(msg, canRetry = false, canReExtract = false) {
  show('error');
  $('error-msg').textContent               = msg;
  $('btn-retry').style.display             = canRetry     ? 'block' : 'none';
  $('btn-re-extract').style.display        = canReExtract ? 'block' : 'none';
}

// ── Buttons ───────────────────────────────────────────────────────────────────
$('btn-save-text').addEventListener('click',          () => sendToScrollbase());
$('btn-save-text-only').addEventListener('click',     () => sendToScrollbase());
$('btn-save-text-only-rec').addEventListener('click', async () => {
  clearInterval(timerInterval);
  await chrome.runtime.sendMessage({ action: 'stopRecording' });
  await chrome.storage.session.remove(['recordingSession', 'savedExtracted']);
  sendToScrollbase();
});
$('btn-record').addEventListener('click', startRecording);
$('btn-done').addEventListener('click',   stopRecording);

$('btn-re-extract').addEventListener('click', () => {
  extracted = null;
  init();
});

$('btn-retry').addEventListener('click', async () => {
  const { failedPayload } = await chrome.storage.local.get('failedPayload');
  if (!failedPayload) return;
  const { payload } = failedPayload;
  if (isSending) return;
  isSending = true;
  show('sending');
  const { url, apiKey } = await getSettings();
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers['X-API-Key'] = apiKey;
  try {
    const resp = await fetch(`${url}/ingest/content`, {
      method: 'POST', headers, body: JSON.stringify(payload),
      signal: AbortSignal.timeout(payload.audio_base64 ? FETCH_TIMEOUT_AUDIO : FETCH_TIMEOUT_TEXT),
    });
    if (!resp.ok) throw new Error(`${resp.status}`);
    await chrome.storage.local.remove('failedPayload');
    show('success');
    $('success-title').textContent = payload.title || '';
  } catch (e) {
    showError(classifyError(e), true);
  } finally {
    isSending = false;
  }
});

$('btn-open-options').addEventListener('click', () => chrome.runtime.openOptionsPage());
$('btn-setup').addEventListener('click',        () => chrome.runtime.openOptionsPage());
$('settings-toggle').addEventListener('click',  () => chrome.runtime.openOptionsPage());

init();
