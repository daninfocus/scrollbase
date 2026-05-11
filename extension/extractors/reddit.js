// Injected into tab. Handles both new Reddit (shreddit) and old Reddit DOM.
(function () {
  const url = location.href;
  const isOld = location.hostname === 'old.reddit.com';

  if (isOld) {
    return extractOld();
  }
  return extractNew();

  // ── New Reddit (shreddit) ─────────────────────────────────────────────────
  function extractNew() {
    const postEl = document.querySelector('shreddit-post') ||
                   document.querySelector('[data-testid="post-container"]');

    const title = document.querySelector('h1')?.innerText.trim() ||
                  document.querySelector('[data-testid="post-title"]')?.innerText.trim() ||
                  document.title.replace(/\s*:.*$/, '').trim();

    const bodyEl = document.querySelector('[data-click-id="text"] .md') ||
                   document.querySelector('[id*="post-rtjson-content"]') ||
                   document.querySelector('[data-testid="post-content"]');
    const postBody = bodyEl?.innerText.trim() || '';

    const author = document.querySelector('[data-testid="post_author_link"]')?.innerText.trim() ||
                   postEl?.getAttribute('author') ||
                   null;

    const subredditEl = document.querySelector('[data-testid="subreddit-name"]') ||
                        document.querySelector('a[href*="/r/"]');
    const subreddit = subredditEl?.innerText.trim() || '';

    const scoreEl = document.querySelector('[id*="vote-arrows"] faceplate-number') ||
                    document.querySelector('[data-testid="vote-count"]');
    const score = scoreEl?.innerText.trim() || null;

    // Comments — new Reddit
    const commentEls = Array.from(document.querySelectorAll('shreddit-comment, [data-testid="comment"]')).slice(0, 20);
    const comments = commentEls.map(el => {
      const commentAuthor = el.getAttribute('author') ||
                            el.querySelector('[data-testid="comment_author_link"]')?.innerText || '?';
      const body = el.querySelector('.md, [id*="comment-rtjson"]')?.innerText.trim() || '';
      const commentScore = el.getAttribute('score') || '';
      return body ? `**${commentAuthor}** (${commentScore})\n${body}` : null;
    }).filter(Boolean);

    const totalCommentEls = document.querySelectorAll('shreddit-comment, [data-testid="comment"]').length;
    const commentsTruncated = totalCommentEls > 20;

    const parts = [postBody];
    if (comments.length) parts.push('## Comments\n\n' + comments.join('\n\n---\n\n'));

    const raw = parts.join('\n\n').trim();
    const body_text = raw.slice(0, 30000);
    const textTruncated = raw.length > 30000;

    return {
      title: title || 'Reddit post',
      body_text: body_text || title,
      author,
      thumbnail_url: document.querySelector('meta[property="og:image"]')?.content || null,
      metadata: { subreddit, author, score, comment_count: comments.length, comments_truncated: commentsTruncated, text_truncated: textTruncated },
    };
  }

  // ── Old Reddit ────────────────────────────────────────────────────────────
  function extractOld() {
    const title = document.querySelector('.title.may-blank')?.innerText.trim() ||
                  document.querySelector('#siteTable .title')?.innerText.trim() ||
                  document.title;

    const postBody = document.querySelector('.usertext-body .md')?.innerText.trim() || '';
    const author   = document.querySelector('.author')?.innerText.trim() || null;
    const subreddit = document.querySelector('.subreddit')?.innerText.trim() || '';
    const score = document.querySelector('.score.unvoted, .score.likes, .score.dislikes')?.title || null;

    const allCommentEls = document.querySelectorAll('.comment');
    const commentEls = Array.from(allCommentEls).slice(0, 20);
    const commentsTruncated = allCommentEls.length > 20;
    const comments = commentEls.map(el => {
      const commentAuthor = el.querySelector('.author')?.innerText || '?';
      const body = el.querySelector('.usertext-body .md')?.innerText.trim() || '';
      const commentScore = el.querySelector('.score')?.title || '';
      if (!body || body === '[deleted]' || commentAuthor === 'AutoModerator') return null;
      return `**${commentAuthor}** (${commentScore})\n${body}`;
    }).filter(Boolean);

    const parts = [postBody];
    if (comments.length) parts.push('## Comments\n\n' + comments.join('\n\n---\n\n'));

    const raw = parts.join('\n\n').trim();
    const body_text = raw.slice(0, 30000);
    const textTruncated = raw.length > 30000;

    return {
      title: title || 'Reddit post',
      body_text: body_text || title,
      author,
      thumbnail_url: document.querySelector('meta[property="og:image"]')?.content || null,
      metadata: { subreddit, author, score, comment_count: comments.length, comments_truncated: commentsTruncated, text_truncated: textTruncated },
    };
  }
})();
