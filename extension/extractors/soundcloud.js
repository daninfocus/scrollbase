// Injected into tab. Extracts track, album, or artist info from SoundCloud.
(function () {
  // SoundCloud is heavily client-rendered — og: meta tags are the most reliable hook.
  const og_title = document.querySelector('meta[property="og:title"]')?.content || '';
  const og_desc  = document.querySelector('meta[property="og:description"]')?.content || '';
  const og_image = document.querySelector('meta[property="og:image"]')?.content || null;

  // Title element (rendered by the player)
  const titleEl  = document.querySelector('.soundTitle__title span, h1.soundTitle__title');
  const artistEl = document.querySelector('.soundTitle__usernameText, .profileHeaderInfo__userName a');

  const trackTitle = titleEl?.innerText.trim() || og_title;
  const artist     = artistEl?.innerText.trim() || null;

  // Description
  const descEl = document.querySelector('.truncatedAudioInfo__content span, .soundContext__context');
  const description = descEl?.innerText.trim() || og_desc;

  // Genre / tags
  const tagEls = document.querySelectorAll('.sc-tag');
  const tags = Array.from(tagEls).map(el => el.innerText.trim()).filter(Boolean).slice(0, 8);

  // Play count / likes (nice-to-have metadata)
  const playsEl = document.querySelector('.sc-ministats-item abbr[title]');
  const plays = playsEl?.getAttribute('title') || null;

  const body_text = [description, tags.length ? `Tags: ${tags.join(', ')}` : ''].filter(Boolean).join('\n\n');

  return {
    title: artist ? `${trackTitle} — ${artist}` : trackTitle,
    body_text: body_text || trackTitle,
    author: artist,
    thumbnail_url: og_image,
    metadata: { soundcloud_url: location.href, tags, plays, category: 'music' },
  };
})();
