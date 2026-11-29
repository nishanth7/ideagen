const PAIN_KEYWORDS = [
  'wish there was',
  'is there a tool',
  'frustrat',
  'hate',
  'manual',
  'too expensive',
  'alternative',
  'workaround',
  'annoying',
  'waste of time',
  'struggl',
  'problem',
  'broken',
  'pain',
];

function createAbortError() {
  const error = new Error('Scan stopped by user.');
  error.name = 'AbortError';
  error.statusCode = 499;
  return error;
}

function stripHtml(input) {
  return String(input || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function scorePainSignal(text) {
  const lower = text.toLowerCase();
  let score = 0;
  for (const kw of PAIN_KEYWORDS) {
    if (lower.includes(kw)) score += 2;
  }
  if (text.length > 120) score += 1;
  return score;
}

async function fetchJsonSafe(url, { signal, headers = {} } = {}) {
  const response = await fetch(url, {
    signal,
    headers: {
      'User-Agent': 'PainPointRadar/1.0 (personal market research app)',
      Accept: 'application/json',
      ...headers,
    },
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return response.json();
}

async function searchRedditViaPullPush(niche, signal) {
  const clean = niche.trim();
  const subQuery = encodeURIComponent(clean);
  const painQuery = encodeURIComponent(`${clean} tool OR alternative OR frustrating OR wish`);

  const [subs, comments] = await Promise.allSettled([
    fetchJsonSafe(
      `https://api.pullpush.io/reddit/search/submission/?q=${painQuery}&size=10`,
      { signal }
    ),
    fetchJsonSafe(
      `https://api.pullpush.io/reddit/search/comment/?q=${subQuery}&size=10`,
      { signal }
    ),
  ]);

  const items = [];

  if (subs.status === 'fulfilled' && Array.isArray(subs.value?.data)) {
    for (const post of subs.value.data) {
      const subreddit = String(post.subreddit || '').toLowerCase();
      if (subreddit.includes('deal') || subreddit.includes('coupon')) continue;

      const body = stripHtml(post.selftext || '');
      const title = stripHtml(post.title || '');
      const combined = body ? `${title} — ${body}` : title;
      if (combined.length < 40) continue;

      const url = post.permalink
        ? `https://www.reddit.com${post.permalink}`
        : post.full_link || '';
      if (!url) continue;

      items.push({
        title: title || `r/${post.subreddit || 'reddit'} discussion`,
        url,
        content: combined.slice(0, 700),
        query: `Reddit (PullPush): ${clean}`,
        painScore: scorePainSignal(combined) + 2,
      });
    }
  }

  if (comments.status === 'fulfilled' && Array.isArray(comments.value?.data)) {
    for (const c of comments.value.data) {
      const body = stripHtml(c.body || '');
      if (body.length < 70 || body === '[deleted]' || body === '[removed]') continue;

      const url = c.permalink ? `https://www.reddit.com${c.permalink}` : '';
      if (!url) continue;

      items.push({
        title: `Reddit comment in r/${c.subreddit || 'community'}`,
        url,
        content: body.slice(0, 700),
        query: `Reddit Comments (PullPush): ${clean}`,
        painScore: scorePainSignal(body) + 1,
      });
    }
  }

  return items;
}

async function searchHackerNews(niche, signal) {
  const clean = niche.trim();
  const q1 = encodeURIComponent(clean);
  const data = await fetchJsonSafe(
    `https://hn.algolia.com/api/v1/search?query=${q1}&tags=(story,comment)&hitsPerPage=12`,
    { signal }
  );

  const hits = Array.isArray(data?.hits) ? data.hits : [];
  const items = [];

  for (const hit of hits) {
    const text = stripHtml(hit.comment_text || hit.story_text || '');
    const title = stripHtml(hit.title || hit.story_title || 'Hacker News discussion');
    const combined = text || title;
    if (combined.length < 35) continue;

    const url = hit.objectID
      ? `https://news.ycombinator.com/item?id=${hit.objectID}`
      : hit.url || '';
    if (!url) continue;

    items.push({
      title,
      url,
      content: combined.slice(0, 700),
      query: `Hacker News: ${clean}`,
      painScore: scorePainSignal(combined) + (text ? 2 : 0),
    });
  }

  return items;
}

async function searchGitHubAndStackExchange(niche, signal) {
  const clean = niche.trim();
  const ghQuery = encodeURIComponent(`${clean} frustrating OR "feature request" OR workaround is:issue`);
  const seQuery = encodeURIComponent(clean);

  const [gh, se] = await Promise.allSettled([
    fetchJsonSafe(
      `https://api.github.com/search/issues?q=${ghQuery}&per_page=8`,
      { signal }
    ),
    fetchJsonSafe(
      `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&q=${seQuery}&site=stackoverflow&pagesize=6&filter=withbody`,
      { signal }
    ),
  ]);

  const items = [];

  if (gh.status === 'fulfilled' && Array.isArray(gh.value?.items)) {
    for (const issue of gh.value.items) {
      const title = stripHtml(issue.title || '');
      const body = stripHtml(issue.body || '');
      const combined = body ? `${title} — ${body}` : title;
      if (!issue.html_url || combined.length < 40) continue;

      items.push({
        title: title || 'GitHub Issue',
        url: issue.html_url,
        content: combined.slice(0, 700),
        query: `GitHub Issues: ${clean}`,
        painScore: scorePainSignal(combined) + 1,
      });
    }
  }

  if (se.status === 'fulfilled' && Array.isArray(se.value?.items)) {
    for (const q of se.value.items) {
      const title = stripHtml(q.title || '');
      const body = stripHtml(q.body || '');
      const combined = body ? `${title} — ${body}` : title;
      if (!q.link || combined.length < 40) continue;

      items.push({
        title: title || 'StackOverflow Question',
        url: q.link,
        content: combined.slice(0, 700),
        query: `StackExchange: ${clean}`,
        painScore: scorePainSignal(combined),
      });
    }
  }

  return items;
}

/**
 * Search Reddit (PullPush), Hacker News, GitHub Issues, and StackExchange with ZERO API credits.
 * @param {string} niche
 * @param {{ signal?: AbortSignal, onQueryComplete?: (info: { completed: number, total: number, query: string, creditsUsed: number, snippetsFound: number }) => void }} [options]
 */
export async function searchPainPointsFree(niche, options = {}) {
  const { signal, onQueryComplete } = options;

  if (signal?.aborted) {
    throw createAbortError();
  }

  const sources = [
    { label: 'Reddit Discussions (PullPush)', fn: () => searchRedditViaPullPush(niche, signal) },
    { label: 'Hacker News (Algolia)', fn: () => searchHackerNews(niche, signal) },
    { label: 'GitHub Issues & StackExchange', fn: () => searchGitHubAndStackExchange(niche, signal) },
  ];

  const allItems = [];
  const seenUrls = new Set();
  const errors = [];
  let completed = 0;

  await Promise.allSettled(
    sources.map(async (source) => {
      try {
        const found = await source.fn();
        for (const item of found) {
          if (!item.url || seenUrls.has(item.url)) continue;
          seenUrls.add(item.url);
          allItems.push(item);
        }
      } catch (err) {
        if (err?.name === 'AbortError' || signal?.aborted) {
          throw err;
        }
        errors.push(`${source.label}: ${err?.message || 'failed'}`);
      } finally {
        completed += 1;
        if (typeof onQueryComplete === 'function' && !signal?.aborted) {
          onQueryComplete({
            completed,
            total: sources.length,
            query: source.label,
            creditsUsed: 0,
            snippetsFound: allItems.length,
          });
        }
      }
    })
  );

  if (signal?.aborted) {
    throw createAbortError();
  }

  if (allItems.length === 0 && errors.length === sources.length) {
    const error = new Error(`Free web search failed across all sources: ${errors[0]}`);
    error.statusCode = 502;
    throw error;
  }

  // Prioritize strongest pain-point matches while keeping diversity across sources
  allItems.sort((a, b) => b.painScore - a.painScore);

  const snippets = allItems.slice(0, 15).map(({ title, url, content, query }) => ({
    title,
    url,
    content,
    query,
  }));

  return {
    snippets,
    creditsUsed: 0,
    queriesExecuted: completed,
    sourceEngine: 'free',
  };
}

/**
 * Fetch live Ask HN & Reddit pain-point headlines (0 credits) to inspire dynamic AI niche picking.
 * @param {AbortSignal} [signal]
 * @returns {Promise<string[]>}
 */
export async function fetchTrendingPainSignals(signal) {
  const [hnRes, redditRes] = await Promise.allSettled([
    fetchJsonSafe(
      'https://hn.algolia.com/api/v1/search_by_date?tags=ask_hn&hitsPerPage=8',
      { signal }
    ),
    fetchJsonSafe(
      'https://api.pullpush.io/reddit/search/submission/?q=frustrating+OR+%22wish+there+was%22+OR+%22is+there+a+tool%22&size=8',
      { signal }
    ),
  ]);

  const titles = [];

  if (hnRes.status === 'fulfilled' && Array.isArray(hnRes.value?.hits)) {
    for (const h of hnRes.value.hits) {
      const title = stripHtml(h.title || '');
      if (title.length > 15) titles.push(title);
    }
  }

  if (redditRes.status === 'fulfilled' && Array.isArray(redditRes.value?.data)) {
    for (const r of redditRes.value.data) {
      const sub = String(r.subreddit || '').toLowerCase();
      if (sub.includes('deal') || sub.includes('coupon')) continue;
      const title = stripHtml(r.title || '');
      if (title.length > 15) titles.push(`[r/${r.subreddit || 'reddit'}] ${title}`);
    }
  }

  return [...new Set(titles)].slice(0, 14);
}
