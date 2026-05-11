// Runs in popup context (ES module). Maps a URL to a source type string.

export function detectSource(url) {
  try {
    const u = new URL(url);
    const h = u.hostname.replace(/^www\./, '');

    // Social / video
    if (/instagram\.com$/.test(h) && /\/(reel|p|tv)\//.test(u.pathname)) return 'instagram';
    if (/tiktok\.com$/.test(h) && /@[^/]+\/video\//.test(u.pathname)) return 'tiktok';
    if (/(twitter|x)\.com$/.test(h) && /\/status\/\d+/.test(u.pathname)) return 'twitter';
    if (/reddit\.com$/.test(h) && /\/r\/[^/]+\/comments\//.test(u.pathname)) return 'reddit';
    if (/youtube\.com$/.test(h) && u.searchParams.has('v')) return 'youtube';
    if (/youtu\.be$/.test(h) && u.pathname.length > 1) return 'youtube';

    // Products
    if (/amazon\.(com|co\.uk|ca|de|fr|es|it|co\.jp|com\.au)$/.test(h) && /\/dp\/|\/gp\/product\//.test(u.pathname)) return 'amazon';
    if (/ebay\.(com|co\.uk|de|fr|es|it|com\.au)$/.test(h) && /\/itm\//.test(u.pathname)) return 'amazon'; // reuse amazon extractor
    if (/store\.steampowered\.com$/.test(h) && /\/app\//.test(u.pathname)) return 'steam';

    // Music
    if (/open\.spotify\.com$/.test(h)) return 'spotify';
    if (/music\.apple\.com$/.test(h)) return 'spotify'; // reuse spotify extractor
    if (/soundcloud\.com$/.test(h) && u.pathname.split('/').length >= 3) return 'soundcloud';

    // Books / film / knowledge
    if (/goodreads\.com$/.test(h) && /\/book\/show\/|\/author\/show\//.test(u.pathname)) return 'goodreads';
    if (/imdb\.com$/.test(h) && /\/(title|name)\//.test(u.pathname)) return 'imdb';

    return 'article';
  } catch {
    return null;
  }
}

export const VIDEO_SOURCES = new Set(['instagram', 'tiktok', 'youtube']);

export const SOURCE_LABELS = {
  instagram:  'Instagram',
  tiktok:     'TikTok',
  twitter:    'Twitter / X',
  reddit:     'Reddit',
  youtube:    'YouTube',
  amazon:     'Product',
  steam:      'Steam',
  spotify:    'Music',
  soundcloud: 'Music',
  goodreads:  'Book',
  imdb:       'Film / TV',
  article:    'Article',
};
