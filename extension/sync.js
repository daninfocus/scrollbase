// Saved-posts sync. Runs in its own extension tab so it survives the popup
// closing and isn't subject to MV3 service-worker suspension.
//
// First run: full sync from newest to oldest, saving the page cursor after
// every page so a stopped sync resumes where it left off.
// After a full sync completed: start from the newest saves and stop at the
// first page that's entirely already in the library.

import { fetchSavedPage, toUpload } from './instagram.js';
import { checkKnown, upload } from './backend.js';

const STATE_KEY = 'syncState'; // { cursor: string|null, fullSyncDone: bool }
const MAX_RETRIES = 3;
const MAX_CONSECUTIVE_FAILURES = 3;
const EXT = { 'video/mp4': 'mp4', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

const $ = id => document.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const pageDelay = () => 2000 + Math.random() * 2000; // pace feed requests like a person scrolling

let stopRequested = false;
let stats;

async function loadState() {
  const r = await chrome.storage.local.get(STATE_KEY);
  return r[STATE_KEY] || { cursor: null, fullSyncDone: false };
}

const saveState = s => chrome.storage.local.set({ [STATE_KEY]: s });

function log(msg) {
  const li = document.createElement('li');
  li.textContent = `${new Date().toLocaleTimeString()}  ${msg}`;
  $('log').prepend(li);
}

function render() {
  for (const k of Object.keys(stats)) $(`stat-${k}`).textContent = stats[k];
}

function setRunning(running) {
  $('start').disabled = running;
  $('reset').disabled = running;
  $('stop').disabled = !running;
  $('status').textContent = running ? 'Syncing…' : 'Idle';
}

async function instagramTab() {
  const [tab] = await chrome.tabs.query({ url: 'https://www.instagram.com/*' });
  if (tab) return tab.id;
  const t = await chrome.tabs.create({ url: 'https://www.instagram.com/', active: false });
  await new Promise(resolve => {
    const onUpdated = (id, info) => {
      if (id === t.id && info.status === 'complete') {
        chrome.tabs.onUpdated.removeListener(onUpdated);
        resolve();
      }
    };
    chrome.tabs.onUpdated.addListener(onUpdated);
  });
  return t.id;
}

async function withRetry(fn) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      if (!e.retryable || attempt >= MAX_RETRIES || stopRequested) throw e;
      const wait = 30_000 * 2 ** attempt;
      log(`${e.message} — retrying in ${wait / 1000}s`);
      await sleep(wait);
    }
  }
}

async function download(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`media download HTTP ${r.status}`);
  return r.blob();
}

async function uploadPost(u) {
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

async function sync() {
  stopRequested = false;
  stats = { pages: 0, uploaded: 0, known: 0, skipped: 0, failed: 0 };
  render();
  setRunning(true);
  let consecutiveFailures = 0;

  try {
    const state = await loadState();
    const incremental = state.fullSyncDone;
    let cursor = incremental ? null : state.cursor;
    log(incremental ? 'Checking for new saves…' : cursor ? 'Resuming full sync…' : 'Starting full sync…');
    const tabId = await instagramTab();

    while (!stopRequested) {
      const page = await withRetry(() => fetchSavedPage(tabId, cursor));
      stats.pages++;

      const uploads = page.items.map(toUpload);
      stats.skipped += uploads.filter(u => !u).length;
      const valid = uploads.filter(Boolean);
      const known = new Set(await checkKnown(valid.map(u => u.meta.shortcode)));
      const fresh = valid.filter(u => !known.has(u.meta.shortcode));
      stats.known += valid.length - fresh.length;
      render();

      for (const u of fresh) {
        if (stopRequested) break;
        try {
          const result = await uploadPost(u);
          stats[result === 'known' ? 'known' : 'uploaded']++;
          consecutiveFailures = 0;
        } catch (e) {
          stats.failed++;
          log(`✗ ${u.meta.shortcode}: ${e.message}`);
          if (++consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
            throw new Error(`${MAX_CONSECUTIVE_FAILURES} uploads failed in a row — is the backend reachable?`);
          }
        }
        render();
      }

      // Stopped mid-page: keep the cursor at this page so a resume redoes it.
      if (stopRequested) break;
      if (incremental && fresh.length === 0) {
        log('Up to date.');
        break;
      }
      if (!page.nextMaxId) {
        await saveState({ cursor: null, fullSyncDone: true });
        log('Reached the end of your saved posts.');
        break;
      }
      cursor = page.nextMaxId;
      if (!incremental) await saveState({ cursor, fullSyncDone: false });
      await sleep(pageDelay());
    }
    if (stopRequested) log('Stopped.');
  } catch (e) {
    log(`Stopped: ${e.message}`);
  } finally {
    setRunning(false);
    render();
  }
}

$('start').addEventListener('click', sync);
$('stop').addEventListener('click', () => { stopRequested = true; $('status').textContent = 'Stopping…'; });
$('reset').addEventListener('click', async () => {
  await saveState({ cursor: null, fullSyncDone: false });
  log('Sync state reset — next sync walks your whole Saved list again.');
});

stats = { pages: 0, uploaded: 0, known: 0, skipped: 0, failed: 0 };
render();
loadState().then(s => {
  $('mode').textContent = s.fullSyncDone
    ? 'Full sync done — next sync only fetches new saves.'
    : s.cursor ? 'A full sync is in progress — Start resumes it.' : 'No sync yet — Start walks your whole Saved list.';
});
