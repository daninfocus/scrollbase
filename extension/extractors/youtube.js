// Injected into tab. Extracts title, channel, description, captions, and chapters.
(function () {
  const title = document.querySelector('h1.ytd-watch-metadata yt-formatted-string')?.innerText.trim() ||
                document.querySelector('h1.title')?.innerText.trim() ||
                document.querySelector('meta[name="title"]')?.content ||
                document.title.replace(' - YouTube', '').trim();

  const channel = document.querySelector('#channel-name a')?.innerText.trim() ||
                  document.querySelector('ytd-channel-name a')?.innerText.trim() ||
                  document.querySelector('#owner-name a')?.innerText.trim() ||
                  null;

  const descEl = document.querySelector('#description-inline-expander .yt-core-attributed-string') ||
                 document.querySelector('#description .ytd-expandable-video-description-body-renderer') ||
                 document.querySelector('#description');
  const description = descEl?.innerText.trim().slice(0, 3000) || '';

  // Captions — snapshot whatever is currently rendered
  const captionSpans = Array.from(
    document.querySelectorAll('.ytp-caption-window-container .ytp-caption-segment')
  );
  let captions = '';
  if (captionSpans.length > 0) {
    // Deduplicate consecutive identical lines
    const lines = captionSpans.map(el => el.innerText.trim()).filter(Boolean);
    const deduped = lines.filter((l, i) => l !== lines[i - 1]);
    captions = deduped.join(' ');
  }

  // Chapter markers from the description
  const chapters = [];
  const chapterRe = /(?:^|\n)([\d:]+)\s+(.+)/g;
  let m;
  while ((m = chapterRe.exec(description)) !== null) {
    chapters.push({ time: m[1], title: m[2].trim() });
  }

  const hasCaptions = captions.length > 20;

  // Detect live / premiere state
  const isLive = !!document.querySelector('.ytp-live-badge[aria-label]') ||
                 document.querySelector('meta[itemprop="isLiveBroadcast"]')?.content === 'True';
  const isPremiere = !isLive && (
    !!document.querySelector('#upcoming-event-button') ||
    /premieres/i.test(document.querySelector('#badge-shape')?.innerText || '')
  );

  const parts = [];
  if (description) parts.push(description);
  if (captions)    parts.push('## Transcript (captured)\n\n' + captions);
  if (isLive)      parts.push('(This is a live stream — full transcript unavailable.)');
  if (isPremiere)  parts.push('(This video has not premiered yet — no transcript available.)');
  const body_text = parts.join('\n\n').trim();

  return {
    title,
    body_text,
    author: channel,
    thumbnail_url: document.querySelector('meta[property="og:image"]')?.content || null,
    metadata: {
      channel,
      chapters,
      has_captions: hasCaptions,
      caption_length: captions.length,
      is_live: isLive,
      is_premiere: isPremiere,
    },
  };
})();
