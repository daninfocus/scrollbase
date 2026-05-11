// Injected into tab. Works on Amazon product pages and eBay item pages.
(function () {
  const isEbay = location.hostname.includes('ebay.');

  if (isEbay) return extractEbay();
  return extractAmazon();

  function extractAmazon() {
    const title =
      document.querySelector('#productTitle')?.innerText.trim() ||
      document.querySelector('h1 span#productTitle')?.innerText.trim() ||
      document.querySelector('meta[property="og:title"]')?.content ||
      document.title;

    // Price — try multiple placements
    const priceWhole = document.querySelector('.a-price-whole')?.innerText.trim().replace(/[^0-9.,]/g, '');
    const priceFrac  = document.querySelector('.a-price-fraction')?.innerText.trim();
    const priceSymbol = document.querySelector('.a-price-symbol')?.innerText.trim() || '$';
    const price = priceWhole
      ? `${priceSymbol}${priceWhole}${priceFrac ? '.' + priceFrac : ''}`
      : document.querySelector('#priceblock_ourprice, #priceblock_dealprice, .apexPriceToPay')?.innerText.trim() || null;

    const brand =
      document.querySelector('#bylineInfo')?.innerText.trim().replace(/^(Brand:|Visit the|Store)?\s*/i, '') ||
      document.querySelector('tr.po-brand .po-break-word')?.innerText.trim() ||
      null;

    const rating =
      document.querySelector('[data-hook="rating-out-of-text"]')?.innerText.trim() ||
      document.querySelector('#acrPopover .a-size-base')?.innerText.trim() ||
      null;

    // ASIN from URL or data attribute
    const asinMatch = location.pathname.match(/\/dp\/([A-Z0-9]{10})/);
    const asin = asinMatch?.[1] || document.querySelector('[data-asin]')?.getAttribute('data-asin') || null;

    // Feature bullets + description
    const bullets = Array.from(document.querySelectorAll('#feature-bullets li span:not(.a-list-item)'))
      .map(el => el.innerText.trim()).filter(t => t.length > 2);
    const desc = document.querySelector('#productDescription p, #productDescription span')?.innerText.trim() || '';
    const body_text = [bullets.join('\n'), desc].filter(Boolean).join('\n\n').slice(0, 8000);

    const thumbnail_url =
      document.querySelector('#landingImage, #imgTagWrapperId img')?.src ||
      document.querySelector('meta[property="og:image"]')?.content || null;

    return {
      title,
      body_text: body_text || title,
      author: brand,
      thumbnail_url,
      metadata: { price, brand, rating, asin, category: 'product', product_url: location.href },
    };
  }

  function extractEbay() {
    const title =
      document.querySelector('h1.x-item-title__mainTitle span')?.innerText.trim() ||
      document.querySelector('#itemTitle')?.innerText.trim().replace(/^Details about\s+/, '') ||
      document.querySelector('meta[property="og:title"]')?.content;

    const price =
      document.querySelector('.x-price-primary .ux-textspans')?.innerText.trim() ||
      document.querySelector('#prcIsum, #buyItNowPrice')?.innerText.trim() || null;

    const seller =
      document.querySelector('.x-sellercard-atf__info__about-seller a')?.innerText.trim() ||
      document.querySelector('#seller-name')?.innerText.trim() || null;

    const desc =
      document.querySelector('#viTabs_0_is p')?.innerText.trim() ||
      document.querySelector('[itemprop="description"]')?.innerText.trim() ||
      document.querySelector('meta[name="description"]')?.content || '';

    const thumbnail_url =
      document.querySelector('#icImg, .ux-image-carousel-item img')?.src ||
      document.querySelector('meta[property="og:image"]')?.content || null;

    return {
      title,
      body_text: desc || title,
      author: seller,
      thumbnail_url,
      metadata: { price, seller, category: 'product', product_url: location.href },
    };
  }
})();
