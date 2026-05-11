// Runs in an offscreen document — survives popup closure.
// Receives a tab stream ID from the background SW, records audio, stores result in session storage.

let mediaRecorder = null;
let chunks = [];

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.target !== 'offscreen') return;

  if (msg.action === 'startCapture') {
    startCapture(msg.streamId).then(() => sendResponse({ ok: true })).catch(e => sendResponse({ error: e.message }));
    return true;
  }
  if (msg.action === 'stopCapture') {
    stopCapture().then(sendResponse).catch(e => sendResponse({ error: e.message }));
    return true;
  }
});

const MAX_AUDIO_BYTES = 8 * 1024 * 1024; // 8 MB — Whisper limit

async function startCapture(streamId) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      mandatory: {
        chromeMediaSource: 'tab',
        chromeMediaSourceId: streamId,
      },
    },
    video: false,
  });

  if (stream.getAudioTracks().length === 0) {
    stream.getTracks().forEach(t => t.stop());
    throw new Error('Tab has no audio — nothing to record');
  }

  chunks = [];
  let totalSize = 0;
  // Prefer opus/webm for smallest file size. Whisper handles it fine.
  const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
    ? 'audio/webm;codecs=opus'
    : 'audio/webm';

  mediaRecorder = new MediaRecorder(stream, { mimeType });
  mediaRecorder.ondataavailable = e => {
    if (e.data.size > 0) {
      totalSize += e.data.size;
      if (totalSize > MAX_AUDIO_BYTES) {
        // Stop recording — blob will be built from chunks collected so far
        mediaRecorder.stop();
        stream.getTracks().forEach(t => t.stop());
        return;
      }
      chunks.push(e.data);
    }
  };
  mediaRecorder.start(1000);
}

function stopCapture() {
  return new Promise((resolve, reject) => {
    if (!mediaRecorder) { resolve({ done: true, size: 0 }); return; }

    mediaRecorder.onstop = async () => {
      try {
        const blob = new Blob(chunks, { type: mediaRecorder.mimeType });
        const base64 = await blobToBase64(blob);
        const format = blob.type.includes('webm') ? 'webm' : 'wav';

        await chrome.storage.session.set({
          audioReady: { base64, format, size: blob.size },
        });
        await chrome.storage.session.remove('recordingSession');

        mediaRecorder = null;
        chunks = [];
        resolve({ done: true, size: blob.size });
      } catch (e) {
        reject(e);
      }
    };

    mediaRecorder.stop();
    // Stop all tracks so the tab recording indicator clears
    mediaRecorder.stream.getTracks().forEach(t => t.stop());
  });
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    if (blob.size === 0) { reject(new Error('Recording produced an empty audio file')); return; }
    const reader = new FileReader();
    reader.onloadend = () => {
      try {
        if (!reader.result || typeof reader.result !== 'string') {
          throw new Error('FileReader returned no data');
        }
        const comma = reader.result.indexOf(',');
        if (comma === -1) throw new Error('FileReader result missing base64 data');
        resolve(reader.result.slice(comma + 1));
      } catch (e) {
        reject(e);
      }
    };
    reader.onerror = () => reject(new Error(`FileReader error: ${reader.error?.message ?? 'unknown'}`));
    reader.readAsDataURL(blob);
  });
}
