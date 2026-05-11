// Service worker — acquires tabCapture stream IDs and manages the offscreen doc.

let recordingTabId = null;

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.action === 'startRecording') {
    startRecording(msg.tabId).then(sendResponse).catch(e => sendResponse({ error: e.message }));
    return true;
  }
  if (msg.action === 'stopRecording') {
    stopRecording().then(sendResponse).catch(e => sendResponse({ error: e.message }));
    return true;
  }
});

async function startRecording(tabId) {
  // Guard against double-start
  const { recordingSession } = await chrome.storage.session.get('recordingSession');
  if (recordingSession && recordingSession.tabId === tabId) {
    // Already recording this tab — return existing startedAt so popup can resume UI
    return { startedAt: recordingSession.startedAt };
  }
  if (recordingSession) {
    // Recording a different tab — stop it first
    await stopRecording().catch(() => {});
  }

  recordingTabId = tabId;

  let streamId;
  try {
    streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tabId });
  } catch (e) {
    recordingTabId = null;
    throw new Error(`Tab audio unavailable: ${e.message}`);
  }

  try {
    await ensureOffscreenDoc();
  } catch (e) {
    recordingTabId = null;
    throw new Error(`Could not create recording context: ${e.message}`);
  }

  try {
    const resp = await chrome.runtime.sendMessage({
      target: 'offscreen', action: 'startCapture', streamId,
    });
    if (resp?.error) throw new Error(resp.error);
  } catch (e) {
    recordingTabId = null;
    await chrome.storage.session.remove('recordingSession').catch(() => {});
    throw new Error(`Recording setup failed: ${e.message}`);
  }

  const startedAt = Date.now();
  await chrome.storage.session.set({ recordingSession: { tabId, startedAt } });
  return { startedAt };
}

async function stopRecording() {
  recordingTabId = null;
  const contexts = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  if (contexts.length === 0) {
    // No offscreen doc — nothing to stop; clean up session storage
    await chrome.storage.session.remove('recordingSession').catch(() => {});
    return { stopping: true };
  }
  await chrome.runtime.sendMessage({ target: 'offscreen', action: 'stopCapture' }).catch(() => {});
  return { stopping: true };
}

async function ensureOffscreenDoc() {
  const existing = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  if (existing.length > 0) return;
  await chrome.offscreen.createDocument({
    url:           'offscreen.html',
    reasons:       ['USER_MEDIA'],
    justification: 'Capture tab audio for Whisper transcription',
  });
}

// Auto-stop if the recorded tab closes or navigates away
chrome.tabs.onRemoved.addListener(tabId => {
  if (tabId === recordingTabId) stopRecording().catch(() => {});
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (tabId === recordingTabId && changeInfo.url) stopRecording().catch(() => {});
});
