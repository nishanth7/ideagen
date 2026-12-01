import { matchSubredditsForNiche } from './industryCatalog.js';
import { mineSoftwareReviewGaps } from './reviewMinerService.js';

const PAIN_KEYWORDS = [
  'wish there was',
  'is there a tool',
  'frustrat',
  'hate',
  'manual',
  'spreadsheet',
  'excel',
  'too expensive',
  'alternative',
  'workaround',
  'annoying',
  'waste of time',
  'hours a week',
  'hours every',
  'struggl',
  'broken',
  'pain',
  'software',
  'automate',
];

const BLOCKED_SUBREDDITS = new Set([
  'wellthatsucks',
  'catastrophicfailure',
  'deals',
  'techdealsandalerts',
  'funny',
  'memes',
  'politics',
  'news',
  'worldnews',
  'cryptocurrency',
  'crypto',
  'askreddit',
  'canadianforces',
  'teenagers',
]);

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
    .replace(/&#x27;|&#39;|&#x200B;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

const SPAM_PATTERNS = [
  'utm_source=',
  'back to blog',
  'tools compared',
  'gartner suggests',
  'in issue #',
  'real costs after 90 days',
  'subscribe to my newsletter',
  'check out my app',
  'we just launched',
  'use my link',
  'discount code',
  'promo code',
  'affiliate',
];

function isCleanBody(text) {
  const lower = String(text || '').toLowerCase().trim();
  if (!lower || lower === '[removed]' || lower === '[deleted]') return false;
  if (lower.startsWith('[removed]') || lower.startsWith('[deleted]')) return false;
  if (SPAM_PATTERNS.some((p) => lower.includes(p))) return false;
  return true;
}

function isBlockedSubreddit(sub) {
  const lower = String(sub || '').toLowerCase().trim();
  if (!lower) return false;
  if (lower.startsWith('u_')) return true;
  if (BLOCKED_SUBREDDITS.has(lower)) return true;
  return (
    lower.includes('deal') ||
    lower.includes('coupon') ||
    lower.includes('promo') ||
    lower.includes('talesfrom') ||
    lower.includes('nosleep') ||
    lower.includes('writingprompts')
  );
}

const WORKAROUND_SIGNALS = [
  'zapier',
  'airtable',
  'excel',
  'google sheets',
  'spreadsheet',
  'virtual assistant',
  'hours a week',
  'hours/week',
  'per month',
  '/mo',
  'paying for',
  'manual entry',
  'copy paste',
  'copy-paste',
];

function scorePainSignal(text) {
  const lower = text.toLowerCase();
  let score = 0;
  for (const kw of PAIN_KEYWORDS) {
    if (lower.includes(kw)) score += 2;
  }
  for (const wk of WORKAROUND_SIGNALS) {
    if (lower.includes(wk)) score += 3;
  }
  if (/\$\d+/.test(text)) score += 2;
  if (text.length >= 140) score += 2;
  if (lower.includes('?')) score += 1;
  return score;
}

function simplifySearchQuery(niche) {
  const words = String(niche || '')
    .trim()
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  return words.slice(0, 3).join(' ');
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

function pushRedditPost(items, post, queryLabel, bonusScore = 0) {
  if (isBlockedSubreddit(post.subreddit)) return;
  const title = stripHtml(post.title || '');
  const rawBody = stripHtml(post.selftext || '');
  const lowerTitle = title.toLowerCase();
  if (SPAM_PATTERNS.some((p) => lowerTitle.includes(p))) return;
  if (!isCleanBody(rawBody) && rawBody.length > 0) return;

  const body = isCleanBody(rawBody) ? rawBody : '';
  const combined = body ? `${title} — ${body}` : title;

  if (combined.length < 65) return;

  const url = post.permalink
    ? `https://www.reddit.com${post.permalink}`
    : post.full_link || '';
  if (!url) return;

  const painScore = scorePainSignal(combined) + (body ? 3 : 0) + bonusScore;
  if (painScore < 2) return;

  items.push({
    title: title || `r/${post.subreddit || 'reddit'} discussion`,
    url,
    content: combined.slice(0, 750),
    query: queryLabel,
    painScore,
  });
}

async function searchRedditViaPullPush(niche, subreddits, signal) {
  const clean = simplifySearchQuery(niche);
  const encodedNiche = encodeURIComponent(clean);
  const requests = [
    fetchJsonSafe(
      `https://api.pullpush.io/reddit/search/submission/?q=${encodedNiche}&size=15`,
      { signal }
    ).then((data) => ({ kind: 'sub', label: `Reddit: ${clean}`, data })),
    fetchJsonSafe(
      `https://api.pullpush.io/reddit/search/comment/?q=${encodedNiche}&size=15`,
      { signal }
    ).then((data) => ({ kind: 'comment', label: `Reddit Comments: ${clean}`, data })),
  ];

  // Also query industry-matched practitioner subreddits with single pain-point terms (no OR!)
  const painTerms = ['spreadsheet', 'frustrating', 'manual', 'software'];
  for (let i = 0; i < Math.min(subreddits.length, 3); i++) {
    const sub = subreddits[i];
    const term = painTerms[i % painTerms.length];
    requests.push(
      fetchJsonSafe(
        `https://api.pullpush.io/reddit/search/submission/?subreddit=${encodeURIComponent(sub)}&q=${encodeURIComponent(term)}&size=8`,
        { signal }
      ).then((data) => ({ kind: 'sub', label: `r/${sub} (${term})`, bonus: 6, data }))
    );
  }

  const settled = await Promise.allSettled(requests);
  const items = [];

  for (const res of settled) {
    if (res.status !== 'fulfilled') continue;
    const { kind, label, bonus = 0, data } = res.value;
    const list = Array.isArray(data?.data) ? data.data : [];

    if (kind === 'sub') {
      for (const post of list) {
        pushRedditPost(items, post, label, bonus);
      }
    } else {
      for (const c of list) {
        if (isBlockedSubreddit(c.subreddit)) continue;
        const body = stripHtml(c.body || '');
        if (!isCleanBody(body) || body.length < 85) continue;
        const url = c.permalink ? `https://www.reddit.com${c.permalink}` : '';
        if (!url) continue;

        const painScore = scorePainSignal(body) + 1;
        if (painScore < 2) continue;

        items.push({
          title: `Practitioner comment in r/${c.subreddit || 'reddit'}`,
          url,
          content: body.slice(0, 750),
          query: label,
          painScore,
        });
      }
    }
  }

  return items;
}

async function searchHackerNews(niche, signal) {
  const clean = simplifySearchQuery(niche);
  const data = await fetchJsonSafe(
    `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(clean)}&tags=(story,comment)&hitsPerPage=12`,
    { signal }
  );

  const hits = Array.isArray(data?.hits) ? data.hits : [];
  const items = [];

  for (const hit of hits) {
    const text = stripHtml(hit.comment_text || hit.story_text || '');
    const title = stripHtml(hit.title || hit.story_title || 'Hacker News discussion');
    const combined = text ? `${title} — ${text}` : title;
    if (combined.length < 65) continue;

    const url = hit.objectID
      ? `https://news.ycombinator.com/item?id=${hit.objectID}`
      : hit.url || '';
    if (!url) continue;

    const painScore = scorePainSignal(combined) + (text ? 2 : 0);
    if (painScore < 2) continue;

    items.push({
      title,
      url,
      content: combined.slice(0, 750),
      query: `Hacker News: ${clean}`,
      painScore,
    });
  }

  return items;
}

async function searchGitHubAndStackExchange(niche, signal) {
  const clean = simplifySearchQuery(niche);
  const ghQuery = encodeURIComponent(`${clean} workaround is:issue`);
  const seQuery = encodeURIComponent(clean);

  const [gh, se] = await Promise.allSettled([
    fetchJsonSafe(
      `https://api.github.com/search/issues?q=${ghQuery}&per_page=6`,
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
      if (!issue.html_url || combined.length < 75) continue;

      const painScore = scorePainSignal(combined);
      if (painScore < 3) continue;

      items.push({
        title: title || 'GitHub Issue',
        url: issue.html_url,
        content: combined.slice(0, 750),
        query: `GitHub Issues: ${clean}`,
        painScore,
      });
    }
  }

  if (se.status === 'fulfilled' && Array.isArray(se.value?.items)) {
    for (const q of se.value.items) {
      const title = stripHtml(q.title || '');
      const body = stripHtml(q.body || '');
      const combined = body ? `${title} — ${body}` : title;
      if (!q.link || combined.length < 75) continue;

      const painScore = scorePainSignal(combined);
      if (painScore < 2) continue;

      items.push({
        title: title || 'StackOverflow Question',
        url: q.link,
        content: combined.slice(0, 750),
        query: `StackExchange: ${clean}`,
        painScore,
      });
    }
  }

  return items;
}

/**
 * Search Reddit (PullPush), Hacker News, GitHub Issues, and StackExchange with ZERO API credits.
 * @param {string} niche
 * @param {{ signal?: AbortSignal, subreddits?: string[], onQueryComplete?: Function }} [options]
 */
export async function searchPainPointsFree(niche, options = {}) {
  const { signal, onQueryComplete } = options;

  if (signal?.aborted) {
    throw createAbortError();
  }

  const matchedSubs =
    Array.isArray(options.subreddits) && options.subreddits.length > 0
      ? options.subreddits
      : matchSubredditsForNiche(niche);

  const sources = [
    {
      label: 'Reddit Practitioner Threads (PullPush)',
      fn: () => searchRedditViaPullPush(niche, matchedSubs, signal),
    },
    {
      label: 'Hacker News (Algolia)',
      fn: () => searchHackerNews(niche, signal),
    },
    {
      label: 'GitHub Issues & StackExchange',
      fn: () => searchGitHubAndStackExchange(niche, signal),
    },
    {
      label: 'App Store 1–3★ & WordPress Gaps',
      fn: () => mineSoftwareReviewGaps(niche, signal),
    },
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
 * Fetch real practitioner pain-point threads directly from an industry vertical's subreddits.
 * Grounding dynamic niche discovery in real subreddit threads prevents hallucinated/repetitive niches.
 */
export async function fetchIndustryPainSignals(vertical, signal) {
  const subs = vertical?.subreddits || [];
  const terms = ['spreadsheet', 'manual', 'frustrating', 'software', 'tool'];

  const requests = subs.slice(0, 3).map((sub, idx) => {
    const term = terms[idx % terms.length];
    return fetchJsonSafe(
      `https://api.pullpush.io/reddit/search/submission/?subreddit=${encodeURIComponent(sub)}&q=${encodeURIComponent(term)}&size=6`,
      { signal }
    ).then((data) => ({ sub, data }));
  });

  const settled = await Promise.allSettled(requests);
  const headlines = [];
  const snippets = [];
  const seenUrls = new Set();

  for (const res of settled) {
    if (res.status !== 'fulfilled') continue;
    const { sub, data } = res.value;
    const list = Array.isArray(data?.data) ? data.data : [];

    for (const post of list) {
      const title = stripHtml(post.title || '');
      const rawBody = stripHtml(post.selftext || '');
      const body = isCleanBody(rawBody) ? rawBody : '';
      const combined = body ? `${title} — ${body}` : title;
      if (combined.length < 50) continue;

      const url = post.permalink ? `https://www.reddit.com${post.permalink}` : '';
      if (url && !seenUrls.has(url)) {
        seenUrls.add(url);
        snippets.push({
          title,
          url,
          content: combined.slice(0, 750),
          query: `r/${sub}`,
        });
      }
      headlines.push(`[r/${sub}] ${title}`);
    }
  }

  return {
    headlines: [...new Set(headlines)].slice(0, 12),
    snippets: snippets.slice(0, 10),
  };
}
