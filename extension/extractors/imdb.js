// Injected into tab. Extracts film, TV show, or person info from IMDB.
(function () {
  const isPerson = /\/name\//.test(location.pathname);
  if (isPerson) return extractPerson();
  return extractTitle();

  function extractTitle() {
    // og: tags are reliable on IMDB even with heavy JS rendering
    const og_title = document.querySelector('meta[property="og:title"]')?.content || '';
    const og_desc  = document.querySelector('meta[property="og:description"]')?.content || '';
    const og_image = document.querySelector('meta[property="og:image"]')?.content || null;

    // Year — in title "(2024)" or from schema
    const yearMatch = og_title.match(/\((\d{4})\)/);
    const year = yearMatch?.[1] || null;
    const title = og_title.replace(/\s*\(\d{4}\).*$/, '').trim() || og_title;

    // Rating
    const ratingEl =
      document.querySelector('[data-testid="hero-rating-bar__aggregate-rating__score"] span:first-child') ||
      document.querySelector('.sc-bde20123-1') ||
      document.querySelector('[itemprop="ratingValue"]');
    const rating = ratingEl?.innerText.trim() || null;

    // Type: movie / tvSeries / tvMiniSeries
    const typeEl = document.querySelector('[data-testid="hero-title-block__metadata"] li');
    const contentType = typeEl?.innerText.trim() || null;

    // Director(s)
    const directorEls = document.querySelectorAll('[data-testid="title-pc-principal-credit"]:first-child a');
    const directors = Array.from(directorEls).map(el => el.innerText.trim()).filter(Boolean);

    // Cast — first few names
    const castEls = document.querySelectorAll('[data-testid="title-cast-item__actor"]');
    const cast = Array.from(castEls).map(el => el.innerText.trim()).filter(Boolean).slice(0, 8);

    // Genre chips
    const genreEls = document.querySelectorAll('[data-testid="genres"] .ipc-chip span');
    const genres = Array.from(genreEls).map(el => el.innerText.trim()).filter(Boolean);

    // Plot — longer version
    const plotEl =
      document.querySelector('[data-testid="plot-xl"]') ||
      document.querySelector('[data-testid="plot-l"]') ||
      document.querySelector('[data-testid="plot-xs_to_m"]');
    const plot = plotEl?.innerText.trim() || og_desc;

    const body_text = [
      plot,
      directors.length ? `Director: ${directors.join(', ')}` : '',
      cast.length ? `Cast: ${cast.join(', ')}` : '',
      genres.length ? `Genres: ${genres.join(', ')}` : '',
      rating ? `Rating: ${rating}/10` : '',
    ].filter(Boolean).join('\n\n');

    return {
      title: og_title || title,
      body_text,
      author: directors[0] || null,
      thumbnail_url: og_image,
      metadata: {
        year, rating, genres, directors, cast: cast.slice(0, 5),
        content_type: contentType,
        category: 'film',
        imdb_url: location.href,
      },
    };
  }

  function extractPerson() {
    const og_title = document.querySelector('meta[property="og:title"]')?.content || document.title;
    const og_desc  = document.querySelector('meta[property="og:description"]')?.content || '';
    const og_image = document.querySelector('meta[property="og:image"]')?.content || null;

    const bioEl = document.querySelector('[data-testid="biography-content"] .ipc-html-content-inner-div') ||
                  document.querySelector('#bio-content p');
    const bio = bioEl?.innerText.trim().slice(0, 2000) || og_desc;

    // Known-for titles
    const knownForEls = document.querySelectorAll('[data-testid="nm_flmg_title"]');
    const knownFor = Array.from(knownForEls).map(el => el.innerText.trim()).filter(Boolean).slice(0, 5);

    return {
      title: og_title,
      body_text: [bio, knownFor.length ? `Known for: ${knownFor.join(', ')}` : ''].filter(Boolean).join('\n\n'),
      author: og_title,
      thumbnail_url: og_image,
      metadata: { category: 'person', known_for: knownFor, imdb_url: location.href },
    };
  }
})();
