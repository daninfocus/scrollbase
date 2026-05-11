// Injected into tab. Extracts the focal tweet + thread from the same author.
(function () {
  const url = location.href;

  const isArticle = /\/i\/article\//.test(url);
  const isTweet   = /\/status\/\d+/.test(url);

  if (!isArticle && !isTweet) return null;

  const userNameEl = document.querySelector('[data-testid="User-Name"]');
  const name   = userNameEl?.querySelector('span')?.innerText.trim() || '';
  const handle = (userNameEl?.querySelector('a[href*="/"]')?.href || '').split('/').pop() || '';

  if (isArticle) {
    const main = document.querySelector('[data-testid="primaryColumn"]') ||
                 document.querySelector('main') ||
                 document.body;
    const clone = main.cloneNode(true);
    clone.querySelectorAll('script,style,nav,header,aside').forEach(el => el.remove());
    const body_text = clone.innerText.replace(/\n{3,}/g, '\n\n').trim().slice(0, 30000);
    return {
      title: document.querySelector('h1')?.innerText.trim() || `Article by @${handle}`,
      body_text,
      author: name || handle,
      thumbnail_url: document.querySelector('meta[property="og:image"]')?.content || null,
      metadata: { handle, type: 'article' },
    };
  }

  // Tweet thread — collect tweets from the same author only
  const allTweetEls = Array.from(document.querySelectorAll('[data-testid="tweetText"]'));
  const tweets = allTweetEls.slice(0, 20).map(el => el.innerText.trim()).filter(Boolean);

  // Quoted tweet — grab inline quoted content if present
  const quotedEl = document.querySelector('[data-testid="tweet"] [data-testid="tweetText"] ~ [data-testid="tweetText"]') ||
                   document.querySelector('[aria-label*="Quote"]');
  const quotedText = quotedEl?.innerText?.trim() || '';

  const likesEl = document.querySelector('[data-testid="like"] span');
  const likes = likesEl?.innerText.trim() || null;

  const avatar = document.querySelector('[data-testid="Tweet-User-Avatar"] img')?.src || null;

  // Partial data if no tweets visible yet (page still loading, or login-gated)
  if (tweets.length === 0) {
    const ogDesc = document.querySelector('meta[property="og:description"]')?.content || '';
    return {
      title: handle ? `@${handle} on X` : name ? `${name} on X` : 'X post',
      body_text: ogDesc,
      author: name || handle || null,
      thumbnail_url: document.querySelector('meta[property="og:image"]')?.content || avatar || null,
      metadata: { handle, tweet_count: 0, likes, partial: true },
    };
  }

  const parts = [tweets.join('\n\n---\n\n')];
  if (quotedText && !tweets.includes(quotedText)) parts.push('> ' + quotedText);
  const body_text = parts.join('\n\n');

  return {
    title: handle ? `Thread by @${handle}` : name ? `Thread by ${name}` : 'X Thread',
    body_text,
    author: name || handle,
    thumbnail_url: avatar,
    metadata: { handle, tweet_count: tweets.length, likes },
  };
})();
