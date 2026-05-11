// Injected into tab. Works on Spotify and Apple Music pages.
(function () {
  const isApple = location.hostname.includes('music.apple.com');
  if (isApple) return extractAppleMusic();
  return extractSpotify();

  function extractSpotify() {
    // Detect entity type from URL: /track/ /album/ /artist/ /playlist/ /episode/ /show/
    const pathType = location.pathname.split('/')[1] || 'unknown';
    const typeLabels = {
      track: 'Track', album: 'Album', artist: 'Artist',
      playlist: 'Playlist', episode: 'Episode', show: 'Podcast',
    };

    // Primary title
    const titleEl =
      document.querySelector('[data-testid="entityTitle"]') ||
      document.querySelector('h1') ||
      document.querySelector('[class*="Type__TypeElement"][as="h1"]');
    const title = titleEl?.innerText.trim() ||
                  document.querySelector('meta[property="og:title"]')?.content ||
                  document.title;

    // Artist / creator links
    const creatorEls = document.querySelectorAll('[data-testid="creator-link"], [data-testid="artist-link"]');
    const artists = Array.from(creatorEls).map(el => el.innerText.trim()).filter(Boolean);
    const author = artists.join(', ') || null;

    // Context (album name for tracks)
    const contextEl = document.querySelector('[data-testid="context-link"]');
    const albumName = contextEl?.innerText.trim() || null;

    // Description / about text (artist pages, playlists)
    const aboutEl =
      document.querySelector('[data-testid="about-section"]') ||
      document.querySelector('[class*="description"]');
    const about = aboutEl?.innerText.trim().slice(0, 1000) || '';

    const og_desc = document.querySelector('meta[property="og:description"]')?.content || '';
    const body_text = [about || og_desc, albumName ? `Album: ${albumName}` : ''].filter(Boolean).join('\n\n');

    const thumbnail_url =
      document.querySelector('meta[property="og:image"]')?.content ||
      document.querySelector('[data-testid="entity-image"] img')?.src || null;

    return {
      title: artists.length ? `${title} — ${artists[0]}` : title,
      body_text: body_text || title,
      author,
      thumbnail_url,
      metadata: {
        spotify_url: location.href,
        entity_type: pathType,
        entity_label: typeLabels[pathType] || pathType,
        album: albumName,
        artists,
        category: 'music',
      },
    };
  }

  function extractAppleMusic() {
    const og_title = document.querySelector('meta[property="og:title"]')?.content || document.title;
    const og_desc  = document.querySelector('meta[property="og:description"]')?.content || '';
    const og_image = document.querySelector('meta[property="og:image"]')?.content || null;

    // Apple Music page titles: "Song Name - Single - Artist" or "Album - Artist"
    const parts = og_title.split(' - ');
    const title  = parts[0]?.trim() || og_title;
    const author = parts[parts.length - 1]?.trim() || null;

    return {
      title: og_title,
      body_text: og_desc || og_title,
      author,
      thumbnail_url: og_image,
      metadata: { apple_music_url: location.href, category: 'music' },
    };
  }
})();
