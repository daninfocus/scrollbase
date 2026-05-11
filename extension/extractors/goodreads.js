// Injected into tab. Extracts book or author info from Goodreads.
(function () {
  const isAuthor = /\/author\/show\//.test(location.pathname);
  if (isAuthor) return extractAuthor();
  return extractBook();

  function extractBook() {
    const title =
      document.querySelector('h1[data-testid="bookTitle"]')?.innerText.trim() ||
      document.querySelector('h1.Text__title1')?.innerText.trim() ||
      document.querySelector('meta[property="og:title"]')?.content?.replace(/ by .*$/, '') ||
      document.title;

    const authorEl =
      document.querySelector('[data-testid="name"]') ||
      document.querySelector('a.authorName span[itemprop="name"]') ||
      document.querySelector('.ContributorLink__name');
    const author = authorEl?.innerText.trim() || null;

    // Rating
    const ratingEl =
      document.querySelector('[data-testid="ratingStatistic"] .RatingStatistics__rating') ||
      document.querySelector('[itemprop="ratingValue"]') ||
      document.querySelector('div.RatingStatistics__rating');
    const rating = ratingEl?.innerText.trim() || null;

    // Genres
    const genreEls = document.querySelectorAll('[data-testid="genresList"] .Button__labelItem, a.bookPageGenreLink');
    const genres = Array.from(genreEls).map(el => el.innerText.trim()).filter(Boolean).slice(0, 6);

    // Description — Goodreads truncates with "...more"; grab the full span
    const descEl =
      document.querySelector('[data-testid="description"] .Formatted') ||
      document.querySelector('#description span:last-child') ||
      document.querySelector('[data-testid="contentContainer"]');
    const description = descEl?.innerText.trim().slice(0, 3000) || '';

    // ISBN from meta or page data
    const isbn = document.querySelector('[itemprop="isbn"]')?.innerText.trim() ||
                 document.querySelector('meta[property="books:isbn"]')?.content || null;

    // Page count
    const pagesEl = document.querySelector('[data-testid="pagesFormat"], [itemprop="numberOfPages"]');
    const pages = pagesEl?.innerText.trim().match(/\d+/)?.[0] || null;

    const thumbnail_url =
      document.querySelector('img.ResponsiveImage, #coverImage')?.src ||
      document.querySelector('meta[property="og:image"]')?.content || null;

    const body_text = [
      description,
      genres.length ? `Genres: ${genres.join(', ')}` : '',
      rating ? `Rating: ${rating}` : '',
      pages ? `Pages: ${pages}` : '',
    ].filter(Boolean).join('\n\n');

    return {
      title: author ? `${title} by ${author}` : title,
      body_text: body_text || title,
      author,
      thumbnail_url,
      metadata: { isbn, rating, pages, genres, category: 'book', goodreads_url: location.href },
    };
  }

  function extractAuthor() {
    const name =
      document.querySelector('h1.authorName span[itemprop="name"]')?.innerText.trim() ||
      document.querySelector('meta[property="og:title"]')?.content ||
      document.title;

    const bio =
      document.querySelector('#aboutAuthor div.aboutAuthorInfo span:last-child')?.innerText.trim() ||
      document.querySelector('[data-testid="authorBioContent"]')?.innerText.trim() ||
      document.querySelector('meta[property="og:description"]')?.content || '';

    const thumbnail_url =
      document.querySelector('img.authorPhotoImg, .leftContainer img')?.src ||
      document.querySelector('meta[property="og:image"]')?.content || null;

    return {
      title: name,
      body_text: bio.slice(0, 3000),
      author: name,
      thumbnail_url,
      metadata: { category: 'author', goodreads_url: location.href },
    };
  }
})();
