// Injected into tab. Extracts game info from a Steam store page.
(function () {
  const title =
    document.querySelector('#appHubAppName, .apphub_AppName')?.innerText.trim() ||
    document.querySelector('meta[property="og:title"]')?.content ||
    document.title;

  // Short description blurb
  const shortDesc =
    document.querySelector('.game_description_snippet, #game_description_snippet')?.innerText.trim() ||
    document.querySelector('meta[property="og:description"]')?.content || '';

  // Detailed description (may be long — cap it)
  const longDesc =
    document.querySelector('#game_area_description')?.innerText.trim().slice(0, 3000) || '';

  // Price
  const priceEl =
    document.querySelector('.game_purchase_price.price') ||
    document.querySelector('.discount_final_price') ||
    document.querySelector('[data-price-final]');
  const price = priceEl?.innerText.trim() || null;

  // Tags (genre chips)
  const tagEls = document.querySelectorAll('a.app_tag, .popular_tags a');
  const tags = Array.from(tagEls).map(el => el.innerText.trim()).filter(Boolean).slice(0, 12);

  // Review summary
  const reviewEl =
    document.querySelector('#userReviews .game_review_summary:not(.not_enough_reviews)') ||
    document.querySelector('.summary.column span');
  const reviewScore = reviewEl?.innerText.trim() || null;

  // Developer / publisher
  const devEl = document.querySelector('#developers_list a, .dev_row a');
  const developer = devEl?.innerText.trim() || null;

  // Release date
  const releaseDateEl = document.querySelector('.release_date .date');
  const releaseDate = releaseDateEl?.innerText.trim() || null;

  const thumbnail_url =
    document.querySelector('meta[property="og:image"]')?.content ||
    document.querySelector('.game_header_image_full')?.src || null;

  const body_text = [shortDesc, longDesc || '', tags.length ? `Tags: ${tags.join(', ')}` : ''].filter(Boolean).join('\n\n');

  return {
    title,
    body_text: body_text || title,
    author: developer,
    thumbnail_url,
    metadata: {
      price, tags, review_score: reviewScore, developer,
      release_date: releaseDate,
      category: 'game',
      steam_url: location.href,
    },
  };
})();
