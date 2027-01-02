import { matchSubredditsForNiche } from './industryCatalog.js';
import {
  fetchRedditThreadComments,
  redditSourceLabel,
  searchRedditComments,
  searchRedditPosts,
} from './redditSourceService.js';
import { mineAppStoreLowStarReviews, mineWordPressPluginGaps } from './reviewMinerService.js';
import {
  createAbortError,
  fetchJsonSafe,
  inferPlatformFromUrl,
  stripHtml,
  withStackExchangeKey,
} from './webFetchUtils.js';

// Phrases that signal a real complaint or unmet need. Deliberately excludes
// generic words ("software", "pain", "pricing") that match marketing posts.
const PAIN_KEYWORDS = [
  'wish there was',
  'is there a tool',
  'is there an app',
  'frustrat',
  'hate ',
  'manually',
  'spreadsheet',
  'excel',
  'too expensive',
  'alternative to',
  'workaround',
  'annoying',
  'waste of time',
  'hours a week',
  'hours every',
  'struggl',
  'broken',
  'pain point',
  'automate',
  'switched from',
  'anyone recommend',
  'nightmare',
  'tedious',
];

const WORKAROUND_SIGNALS = [
  'zapier',
  'airtable',
  'google sheets',
  'spreadsheet',
  'virtual assistant',
  'hours a week',
  'hours/week',
  'per month',
  '/mo',
  'paying for',
  'currently paying',
  'looking for alternative',
  'looking for an alternative',
  'hired a freelancer',
  'hired a va',
  'budget for',
  'is there a saas',
  'manual entry',
  'copy paste',
  'copy-paste',
  'willing to pay',
  'switched to',
  'switched from',
  'subscription',
  'paid app',
  'i paid',
];

// Context showing the person runs a business or bills for their time, so a fix
// has a budget behind it.
const BUSINESS_SIGNALS = [
  'my clients',
  'our clients',
  'my customers',
  'our customers',
  'my business',
  'our business',
  'my shop',
  'my agency',
  'our team',
  'my team',
  'employees',
  'staff',
  'billable',
  'revenue',
  'we pay',
  'i pay',
  'would pay',
  'invoice',
];

// Sources where every result is a complaint about one existing product. Useful
// as supporting evidence, but they must not crowd out open discussions.
const SINGLE_PRODUCT_PLATFORMS = new Set(['App Store', 'GitHub', 'WordPress']);
const SINGLE_PRODUCT_MAX_SHARE = 0.25;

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

const RELEVANCE_STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'app',
  'apps',
  'tool',
  'tools',
  'software',
  'saas',
  'small',
  'business',
  'businesses',
  'management',
  'online',
  'service',
  'services',
]);

function getMaxAgeDays() {
  const raw = Number(process.env.SEARCH_MAX_AGE_DAYS);
  return Number.isFinite(raw) && raw > 0 ? raw : 730;
}

export function recencyCutoffEpochSeconds(now = Date.now()) {
  return Math.floor((now - getMaxAgeDays() * 24 * 60 * 60 * 1000) / 1000);
}

function epochToIso(seconds) {
  const n = Number(seconds);
  return Number.isFinite(n) && n > 0 ? new Date(n * 1000).toISOString() : null;
}

function isCleanBody(text) {
  const lower = String(text || '')
    .toLowerCase()
    .trim();
  if (!lower || lower === '[removed]' || lower === '[deleted]') return false;
  if (lower.startsWith('[removed]') || lower.startsWith('[deleted]')) return false;
  if (SPAM_PATTERNS.some((p) => lower.includes(p))) return false;
  return true;
}

function isBlockedSubreddit(sub) {
  const lower = String(sub || '')
    .toLowerCase()
    .trim();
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

export function scorePainSignal(text) {
  const lower = String(text || '').toLowerCase();
  let score = 0;
  for (const kw of PAIN_KEYWORDS) {
    if (lower.includes(kw)) score += 2;
  }
  for (const wk of WORKAROUND_SIGNALS) {
    if (lower.includes(wk)) score += 3;
  }
  let business = 0;
  for (const bs of BUSINESS_SIGNALS) {
    if (lower.includes(bs)) business += 2;
  }
  score += Math.min(6, business);
  if (/\$\d+/.test(text)) score += 2;
  if (String(text || '').length >= 160) score += 2;
  if (lower.includes('?')) score += 1;
  return score;
}

/**
 * Meaningful niche tokens used for the relevance check (with naive singularization).
 */
export function nicheTokens(niche) {
  return [
    ...new Set(
      String(niche || '')
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3 && !RELEVANCE_STOP_WORDS.has(w))
        .map((w) => (w.length > 4 && w.endsWith('s') ? w.slice(0, -1) : w))
    ),
  ];
}

function escapeRegex(text) {
  return String(text || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * True when the text mentions enough of the niche to be about it (using
 * word-start boundaries so "tax" doesn't match "syntax", while singular
 * "estimate" still matches "estimates").
 * One-token niches need that token; longer niches need at least half (min 1).
 */
export function isRelevantToNiche(text, niche) {
  const tokens = nicheTokens(niche);
  if (tokens.length === 0) return true;
  const hay = String(text || '');
  const hits = tokens.filter((t) => new RegExp(`\\b${escapeRegex(t)}`, 'i').test(hay)).length;
  const needed = tokens.length === 1 ? 1 : Math.max(1, Math.ceil(tokens.length / 2));
  return hits >= needed;
}

// Below this many threads, a second pass runs with a broader query.
const MIN_SNIPPETS_BEFORE_BROADEN = 8;

// Filler words that make keyword search worse ("inventory reconciliation for" ...).
const QUERY_FILLER_WORDS = new Set([
  'a',
  'an',
  'and',
  'at',
  'by',
  'for',
  'from',
  'in',
  'of',
  'on',
  'or',
  'the',
  'to',
  'with',
  'via',
  'using',
]);

function meaningfulWords(niche) {
  return String(niche || '')
    .trim()
    .split(/\s+/)
    .map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter((w) => w.length >= 2 && !QUERY_FILLER_WORDS.has(w.toLowerCase()));
}

/**
 * Keyword query for the free APIs: up to `maxWords` meaningful words of the niche.
 */
export function simplifySearchQuery(niche, maxWords = 3) {
  const words = meaningfulWords(niche);
  return (
    words.length > 0
      ? words
      : String(niche || '')
          .trim()
          .split(/\s+/)
  )
    .slice(0, maxWords)
    .join(' ');
}

/**
 * Broader fallback query used when the first pass finds too little: the last
 * two meaningful words (usually the core task, e.g. "studio instructor payroll"
 * -> "instructor payroll"). Null when it would not differ from the main query.
 */
export function broaderSearchQuery(niche) {
  const words = meaningfulWords(niche);
  if (words.length < 3) return null;
  const broad = words.slice(-2).join(' ');
  return broad.toLowerCase() === simplifySearchQuery(niche).toLowerCase() ? null : broad;
}

function pushRedditPost(items, post, queryLabel, { bonusScore = 0, niche, community = false }) {
  if (isBlockedSubreddit(post.subreddit)) return;
  const title = stripHtml(post.title || '');
  const rawBody = stripHtml(post.selftext || '');
  const lowerTitle = title.toLowerCase();
  if (SPAM_PATTERNS.some((p) => lowerTitle.includes(p))) return;
  if (!isCleanBody(rawBody) && rawBody.length > 0) return;

  const body = isCleanBody(rawBody) ? rawBody : '';
  const combined = body ? `${title} — ${body}` : title;
  if (combined.length < 65) return;

  const relevant = isRelevantToNiche(combined, niche);
  // Keyword-search hits must actually be about the niche. Posts pulled from a
  // niche-matched subreddit that don't mention the niche are only kept when they
  // carry clear pain/workaround signal, and lose their community bonus.
  if (!relevant && (!community || scorePainSignal(combined) < 4)) return;
  const bonus = community && !relevant ? 0 : bonusScore;

  const url = post.permalink ? `https://www.reddit.com${post.permalink}` : post.full_link || '';
  if (!url) return;

  const painScore = scorePainSignal(combined) + (body ? 3 : 0) + bonus;
  if (painScore < 2) return;

  items.push({
    title: title || `r/${post.subreddit || 'reddit'} discussion`,
    url,
    platform: 'Reddit',
    redditPostId: post.id ? String(post.id) : null,
    content: combined.slice(0, 900),
    query: queryLabel,
    painScore,
    postedAt: epochToIso(post.created_utc),
    engagement: {
      score: Number(post.score) || 0,
      comments: Number(post.num_comments) || 0,
    },
  });
}

async function searchReddit(niche, subreddits, signal, deep = true, queryOverride = null) {
  const clean = queryOverride || simplifySearchQuery(niche);
  const afterEpoch = recencyCutoffEpochSeconds();

  const requests = [
    searchRedditPosts({ query: clean, size: deep ? 25 : 12, afterEpoch, signal }).then((data) => ({
      kind: 'sub',
      label: `Reddit: ${clean}`,
      data,
    })),
    searchRedditComments({ query: clean, size: deep ? 25 : 12, afterEpoch, signal }).then((data) => ({
      kind: 'comment',
      label: `Reddit Comments: ${clean}`,
      data,
    })),
  ];

  if (deep) {
    requests.push(
      searchRedditPosts({ query: `${clean} alternative`, size: 12, afterEpoch, signal }).then((data) => ({
        kind: 'sub',
        label: `Reddit Alternatives: ${clean}`,
        bonus: 2,
        data,
      }))
    );
  }

  const painTerms = [
    'currently paying',
    'alternative to',
    'spreadsheet',
    'manually',
    'is there a tool',
    'too expensive',
  ];
  const maxSubs = queryOverride ? 0 : deep ? Math.min(subreddits.length, 4) : Math.min(subreddits.length, 2);
  for (let i = 0; i < maxSubs; i++) {
    const sub = subreddits[i];
    // Alternate between the topic itself and general buying/pain phrases, because
    // broad communities (r/smallbusiness) are mostly off-topic without the topic.
    const term = i % 2 === 0 ? clean : painTerms[i % painTerms.length];
    requests.push(
      searchRedditPosts({ query: term, subreddit: sub, size: 8, afterEpoch, signal }).then((data) => ({
        kind: 'sub',
        label: `r/${sub} (${term})`,
        bonus: 6,
        community: true,
        data,
      }))
    );
  }

  const settled = await Promise.allSettled(requests);
  const failures = settled.filter((r) => r.status === 'rejected');
  if (failures.length === settled.length && settled.length > 0) {
    throw failures[0].reason;
  }

  const items = [];
  for (const res of settled) {
    if (res.status !== 'fulfilled') continue;
    const { kind, label, bonus = 0, community = false, data } = res.value;
    const list = Array.isArray(data) ? data : [];

    if (kind === 'sub') {
      for (const post of list) {
        pushRedditPost(items, post, label, { bonusScore: bonus, niche, community });
      }
    } else {
      for (const c of list) {
        if (isBlockedSubreddit(c.subreddit)) continue;
        const body = stripHtml(c.body || '');
        if (!isCleanBody(body) || body.length < 85) continue;
        if (!isRelevantToNiche(body, niche)) continue;
        const url = c.permalink ? `https://www.reddit.com${c.permalink}` : '';
        if (!url) continue;

        const painScore = scorePainSignal(body) + 1;
        if (painScore < 2) continue;

        items.push({
          title: `Practitioner comment in r/${c.subreddit || 'reddit'}`,
          url,
          platform: 'Reddit',
          content: body.slice(0, 900),
          query: label,
          painScore,
          postedAt: epochToIso(c.created_utc),
          engagement: { score: Number(c.score) || 0, comments: 0 },
        });
      }
    }
  }

  return items;
}

async function searchHackerNews(niche, signal, deep = true, queryOverride = null) {
  const clean = queryOverride || simplifySearchQuery(niche);
  const recency = `numericFilters=${encodeURIComponent(`created_at_i>${recencyCutoffEpochSeconds()}`)}`;
  const requests = [
    fetchJsonSafe(
      `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(clean)}&tags=story&${recency}&hitsPerPage=${deep ? 14 : 8}`,
      { signal }
    ).then((data) => ({ tag: 'story', data })),
  ];

  if (deep) {
    requests.push(
      fetchJsonSafe(
        `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(clean)}&tags=comment&${recency}&hitsPerPage=14`,
        { signal }
      ).then((data) => ({ tag: 'comment', data }))
    );
  }

  const settled = await Promise.allSettled(requests);
  if (settled.every((r) => r.status === 'rejected')) throw settled[0].reason;
  const items = [];

  for (const res of settled) {
    if (res.status !== 'fulfilled') continue;
    const { tag, data } = res.value;
    const hits = Array.isArray(data?.hits) ? data.hits : [];

    for (const hit of hits) {
      const text = stripHtml(hit.comment_text || hit.story_text || '');
      const title = stripHtml(
        hit.title || hit.story_title || (tag === 'comment' ? 'Hacker News comment' : 'Hacker News thread')
      );
      const combined = text ? `${title} — ${text}` : title;
      if (combined.length < 65) continue;
      if (!isRelevantToNiche(combined, niche)) continue;

      const objectId = hit.objectID ? String(hit.objectID) : null;
      const url = objectId ? `https://news.ycombinator.com/item?id=${objectId}` : hit.url || '';
      if (!url) continue;

      const painScore = scorePainSignal(combined) + (text ? 2 : 0) + (hit.num_comments > 15 ? 2 : 0);
      if (painScore < 2) continue;

      items.push({
        title,
        url,
        platform: 'Hacker News',
        hnObjectId: tag === 'story' ? objectId : null,
        content: combined.slice(0, 900),
        query: `Hacker News (${tag}): ${clean}`,
        painScore,
        postedAt: epochToIso(hit.created_at_i),
        engagement: {
          score: Number(hit.points) || 0,
          comments: Number(hit.num_comments) || 0,
        },
      });
    }
  }

  return items;
}

async function searchStackExchangeNetwork(niche, signal, deep = true, queryOverride = null) {
  const clean = queryOverride || simplifySearchQuery(niche);
  const seQuery = encodeURIComponent(clean);
  const fromdate = recencyCutoffEpochSeconds();
  const sites = deep
    ? [
        { site: 'softwarerecs', label: 'SoftwareRecs SE', bonus: 5 },
        { site: 'webapps', label: 'WebApps SE', bonus: 4 },
        { site: 'freelancing', label: 'Freelancing SE', bonus: 3 },
        { site: 'stackoverflow', label: 'StackExchange', bonus: 1 },
      ]
    : [{ site: 'stackoverflow', label: 'StackExchange', bonus: 1 }];

  const settled = await Promise.allSettled(
    sites.map(({ site, label, bonus }) =>
      fetchJsonSafe(
        withStackExchangeKey(
          `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&q=${seQuery}&site=${site}&fromdate=${fromdate}&pagesize=${deep ? 6 : 5}&filter=withbody`
        ),
        { signal }
      ).then((data) => ({ label, bonus, data }))
    )
  );
  if (settled.every((r) => r.status === 'rejected')) throw settled[0].reason;

  const items = [];
  for (const outcome of settled) {
    if (outcome.status !== 'fulfilled') continue;
    const { label, bonus, data } = outcome.value;
    const list = Array.isArray(data?.items) ? data.items : [];
    for (const q of list) {
      const title = stripHtml(q.title || '');
      const body = stripHtml(q.body || '');
      const combined = body ? `${title} — ${body}` : title;
      if (!q.link || combined.length < 70) continue;
      if (!isRelevantToNiche(combined, niche)) continue;

      const painScore = scorePainSignal(combined) + bonus + (q.score >= 3 ? 2 : 0);
      if (painScore < 2) continue;

      items.push({
        title: title || `${label} Question`,
        url: q.link,
        platform: label,
        content: combined.slice(0, 900),
        query: `${label}: ${clean}`,
        painScore,
        postedAt: epochToIso(q.creation_date),
        engagement: {
          score: Number(q.score) || 0,
          comments: Number(q.answer_count) || 0,
        },
      });
    }
  }

  return items;
}

async function searchGitHubIssues(niche, signal, deep = true) {
  const clean = simplifySearchQuery(niche);
  const since = new Date(recencyCutoffEpochSeconds() * 1000).toISOString().slice(0, 10);
  const ghIssueQuery = encodeURIComponent(`${clean} workaround is:issue created:>${since}`);

  const data = await fetchJsonSafe(`https://api.github.com/search/issues?q=${ghIssueQuery}&per_page=${deep ? 10 : 5}`, {
    signal,
  });
  const list = Array.isArray(data?.items) ? data.items : [];
  const items = [];

  for (const issue of list) {
    const title = stripHtml(issue.title || '');
    const body = stripHtml(issue.body || '');
    const combined = body ? `${title} — ${body}` : title;
    if (!issue.html_url || combined.length < 75) continue;
    if (!isRelevantToNiche(combined, niche)) continue;

    const painScore = scorePainSignal(combined) + (issue.comments >= 5 ? 2 : 0);
    if (painScore < 3) continue;

    items.push({
      title: title || 'GitHub Issue',
      url: issue.html_url,
      platform: 'GitHub',
      content: combined.slice(0, 900),
      query: `GitHub Issues: ${clean}`,
      painScore,
      postedAt: issue.created_at || null,
      engagement: {
        score: Number(issue.reactions?.total_count) || 0,
        comments: Number(issue.comments) || 0,
      },
    });
  }

  return items;
}

/**
 * Stage 2 Deep Drill-Down: Fetch actual reply comments inside the top Reddit & HN threads
 * so synthesis reflects community consensus, complaints, and tool recommendations inside threads.
 */
async function drillDownTopDiscussionComments(items, signal) {
  const topReddit = items
    .filter((it) => it.platform === 'Reddit' && it.redditPostId)
    .sort((a, b) => b.painScore - a.painScore)
    .slice(0, 4);

  const topHn = items
    .filter((it) => it.platform === 'Hacker News' && it.hnObjectId)
    .sort((a, b) => b.painScore - a.painScore)
    .slice(0, 4);

  const tasks = [
    ...topReddit.map((item) =>
      fetchRedditThreadComments(item.redditPostId, { size: 8, signal })
        .then((comments) => ({ item, comments, kind: 'reddit' }))
        .catch(() => null)
    ),
    ...topHn.map((item) =>
      fetchJsonSafe(`https://hn.algolia.com/api/v1/items/${encodeURIComponent(item.hnObjectId)}`, {
        signal,
        timeoutMs: 7000,
      })
        .then((data) => ({ item, comments: data?.children || [], kind: 'hn' }))
        .catch(() => null)
    ),
  ];

  if (tasks.length === 0) return 0;

  const settled = await Promise.allSettled(tasks);
  let enrichedCount = 0;

  for (const res of settled) {
    if (res.status !== 'fulfilled' || !res.value) continue;
    const { item, comments, kind } = res.value;
    if (!Array.isArray(comments) || comments.length === 0) continue;

    const topReplies = [];
    for (const c of comments) {
      const raw = kind === 'reddit' ? c?.body : c?.text;
      const clean = stripHtml(raw || '');
      if (!isCleanBody(clean) || clean.length < 45) continue;
      topReplies.push(clean.slice(0, 220));
      if (topReplies.length >= 3) break;
    }

    if (topReplies.length > 0) {
      item.content = `${item.content} | Top replies: ${topReplies.join(' / ')}`.slice(0, 1200);
      item.painScore += 3;
      enrichedCount += 1;
    }
  }

  return enrichedCount;
}

/**
 * Select cross-platform balanced top snippets so no single site crowds out others.
 */
export function selectBalancedSnippets(allItems, maxSnippets = 28) {
  const byPlatform = new Map();
  for (const item of allItems) {
    const platform = item.platform || inferPlatformFromUrl(item.url, item.query);
    if (!byPlatform.has(platform)) byPlatform.set(platform, []);
    byPlatform.get(platform).push({ ...item, platform });
  }

  for (const pool of byPlatform.values()) {
    pool.sort((a, b) => (b.painScore || 0) - (a.painScore || 0));
  }

  const selected = [];
  const seenUrls = new Set();
  const countByPlatform = new Map();
  const singleProductCap = Math.max(2, Math.floor(maxSnippets * SINGLE_PRODUCT_MAX_SHARE));
  const take = (candidate) => {
    seenUrls.add(candidate.url);
    selected.push(candidate);
    countByPlatform.set(candidate.platform, (countByPlatform.get(candidate.platform) || 0) + 1);
  };
  const capped = (platform) =>
    SINGLE_PRODUCT_PLATFORMS.has(platform) && (countByPlatform.get(platform) || 0) >= singleProductCap;

  // Pass 1: Take up to 2 best items from every platform present for diversity
  for (let round = 0; round < 2; round++) {
    for (const pool of byPlatform.values()) {
      const candidate = pool[round];
      if (!candidate || seenUrls.has(candidate.url)) continue;
      take(candidate);
      if (selected.length >= maxSnippets) break;
    }
    if (selected.length >= maxSnippets) break;
  }

  // Pass 2: Fill remaining capacity globally by highest painScore, keeping
  // single-product sources (app reviews, issue trackers) to a minority share.
  if (selected.length < maxSnippets) {
    const remaining = [...byPlatform.values()].flat().sort((a, b) => (b.painScore || 0) - (a.painScore || 0));
    for (const candidate of remaining) {
      if (seenUrls.has(candidate.url) || capped(candidate.platform)) continue;
      take(candidate);
      if (selected.length >= maxSnippets) break;
    }
  }

  const platformCounts = {};
  for (const s of selected) {
    platformCounts[s.platform] = (platformCounts[s.platform] || 0) + 1;
  }

  return {
    selected,
    platformsSearched: Object.keys(platformCounts),
    platformCounts,
  };
}

/**
 * Shape a raw search item into the snippet object passed to the AI and normalizer.
 */
export function toSnippet({ title, url, content, query, platform, postedAt, engagement }) {
  return {
    title,
    url,
    content,
    query,
    platform,
    postedAt: postedAt || null,
    engagement: engagement || null,
  };
}

/**
 * Search open platforms + optional Stage-2 comment-thread drill-down with ZERO API credits.
 * Returns per-source status so partial failures are visible to the user.
 * @param {string} niche
 * @param {{ signal?: AbortSignal, subreddits?: string[], researchDepth?: 'deep' | 'standard', onQueryComplete?: Function }} [options]
 */
export async function searchPainPointsFree(niche, options = {}) {
  const { signal, onQueryComplete } = options;
  const deep = (options.researchDepth || 'deep') !== 'standard';

  if (signal?.aborted) {
    throw createAbortError();
  }

  const matchedSubs =
    Array.isArray(options.subreddits) && options.subreddits.length > 0
      ? options.subreddits
      : matchSubredditsForNiche(niche);

  const sources = [
    {
      label: redditSourceLabel(),
      fn: () => searchReddit(niche, matchedSubs, signal, deep),
    },
    {
      label: 'Hacker News',
      fn: () => searchHackerNews(niche, signal, deep),
    },
    {
      label: 'StackExchange',
      fn: () => searchStackExchangeNetwork(niche, signal, deep),
    },
    {
      label: 'GitHub Issues',
      fn: () => searchGitHubIssues(niche, signal, deep),
    },
    {
      label: 'App Store 1–3★ Reviews',
      fn: () => mineAppStoreLowStarReviews(niche, signal, { deep }),
    },
    {
      label: 'WordPress Plugin Gaps',
      fn: () => mineWordPressPluginGaps(niche, signal, { deep }),
    },
  ];

  const allItems = [];
  const seenUrls = new Set();
  const sourceStatus = [];
  let completed = 0;
  let totalSteps = sources.length + (deep ? 1 : 0);

  const runSources = (list) =>
    Promise.allSettled(
      list.map(async (source) => {
        let added = 0;
        try {
          const found = await source.fn();
          for (const item of found) {
            if (!item.url || seenUrls.has(item.url)) continue;
            seenUrls.add(item.url);
            allItems.push(item);
            added += 1;
          }
          sourceStatus.push({ source: source.label, ok: true, count: added, error: null });
        } catch (err) {
          if (err?.name === 'AbortError' || signal?.aborted) {
            throw err;
          }
          sourceStatus.push({
            source: source.label,
            ok: false,
            count: 0,
            error: err?.message || 'failed',
          });
        } finally {
          completed += 1;
          if (typeof onQueryComplete === 'function' && !signal?.aborted) {
            onQueryComplete({
              completed,
              total: totalSteps,
              query: source.label,
              creditsUsed: 0,
              snippetsFound: allItems.length,
            });
          }
        }
      })
    );

  await runSources(sources);

  if (signal?.aborted) {
    throw createAbortError();
  }

  // Narrow niches ("studio instructor payroll") often match nothing verbatim.
  // Retry the discussion sources once with a broader query before giving up.
  const broadQuery = allItems.length < MIN_SNIPPETS_BEFORE_BROADEN ? broaderSearchQuery(niche) : null;
  if (broadQuery) {
    const broadSources = [
      {
        label: `${redditSourceLabel()} · broader "${broadQuery}"`,
        fn: () => searchReddit(niche, matchedSubs, signal, deep, broadQuery),
      },
      {
        label: `Hacker News · broader "${broadQuery}"`,
        fn: () => searchHackerNews(niche, signal, deep, broadQuery),
      },
      {
        label: `StackExchange · broader "${broadQuery}"`,
        fn: () => searchStackExchangeNetwork(niche, signal, deep, broadQuery),
      },
    ];
    totalSteps += broadSources.length;
    await runSources(broadSources);
  }

  if (signal?.aborted) {
    throw createAbortError();
  }

  if (deep && allItems.length > 0) {
    const enrichedCount = await drillDownTopDiscussionComments(allItems, signal);
    completed += 1;
    if (typeof onQueryComplete === 'function' && !signal?.aborted) {
      onQueryComplete({
        completed,
        total: totalSteps,
        query: `Drilled into ${enrichedCount} top Reddit & HN comment threads`,
        creditsUsed: 0,
        snippetsFound: allItems.length,
      });
    }
  }

  if (signal?.aborted) {
    throw createAbortError();
  }

  const failed = sourceStatus.filter((s) => !s.ok);
  if (allItems.length === 0 && failed.length >= sources.length) {
    const error = new Error(`Free web search failed across all sources: ${failed[0]?.source}: ${failed[0]?.error}`);
    error.statusCode = 502;
    throw error;
  }

  const maxSnippets = deep ? 28 : 14;
  const { selected, platformsSearched, platformCounts } = selectBalancedSnippets(allItems, maxSnippets);

  return {
    snippets: selected.map(toSnippet),
    creditsUsed: 0,
    queriesExecuted: completed,
    sourceEngine: 'free',
    researchDepth: deep ? 'deep' : 'standard',
    platformsSearched,
    platformCounts,
    sourceStatus,
  };
}

/** Run async tasks with at most `limit` at once; results as in Promise.allSettled. */
async function settleLimited(tasks, limit) {
  const results = new Array(tasks.length);
  let next = 0;
  const worker = async () => {
    while (next < tasks.length) {
      const i = next++;
      [results[i]] = await Promise.allSettled([tasks[i]()]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
  return results;
}

/**
 * Search discussion sites only (Reddit, Hacker News, StackExchange) with ready-made phrases.
 * Used to find more people with one known problem, so product reviews and issue trackers are left out.
 * @param {string[]} queries
 * @param {{ subreddits?: string[], signal?: AbortSignal }} [options]
 * @returns {Promise<{ posts: Array, sourceStatus: Array }>}
 */
export async function searchDiscussions(queries, { subreddits = [], signal } = {}) {
  const afterEpoch = recencyCutoffEpochSeconds();
  const inSubreddit = async (subreddit, query) => {
    const items = [];
    const found = await searchRedditPosts({ query, subreddit, size: 10, afterEpoch, signal });
    for (const post of found) {
      pushRedditPost(items, post, `r/${subreddit}: ${query}`, { niche: query, community: true, bonusScore: 4 });
    }
    return items;
  };

  const sources = [
    {
      source: redditSourceLabel(),
      // The free Reddit mirror times out under load, and one timeout makes us skip it for a while.
      limit: 2,
      tasks: [
        ...subreddits.flatMap((sub) => queries.slice(0, 2).map((q) => () => inSubreddit(sub, q))),
        ...queries.map((q) => () => searchReddit(q, [], signal, false, q)),
      ],
    },
    { source: 'Hacker News', limit: 4, tasks: queries.map((q) => () => searchHackerNews(q, signal, true, q)) },
    // One phrase only: StackExchange allows few requests per day without a key.
    {
      source: 'StackExchange',
      limit: 1,
      tasks: queries.slice(0, 1).map((q) => () => searchStackExchangeNetwork(q, signal, true, q)),
    },
  ];
  const posts = new Map();
  const sourceStatus = await Promise.all(
    sources.map(async ({ source, limit, tasks }) => {
      const settled = await settleLimited(tasks, limit);
      const items = settled.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
      for (const item of items) if (!posts.has(item.url)) posts.set(item.url, item);
      const failed = settled.filter((r) => r.status === 'rejected').length;
      return { source, ok: failed < tasks.length, count: items.length, failed, total: tasks.length };
    })
  );
  if (signal?.aborted) throw createAbortError();
  if (sourceStatus.every((s) => !s.ok)) {
    const error = new Error('Reddit, Hacker News and StackExchange could not be reached. Try again in a few minutes.');
    error.statusCode = 502;
    throw error;
  }
  return { posts: [...posts.values()], sourceStatus };
}

/**
 * Fetch real practitioner pain-point threads directly from an industry vertical's subreddits.
 * Grounding dynamic niche discovery in real subreddit threads prevents hallucinated/repetitive niches.
 */
export async function fetchIndustryPainSignals(vertical, signal) {
  const subs = vertical?.subreddits || [];
  const topic = vertical?.searchTerm;
  const terms = topic
    ? [`${topic} software`, `${topic} tool`, topic]
    : ['spreadsheet', 'manually', 'frustrating', 'is there a tool', 'too expensive'];
  const after = recencyCutoffEpochSeconds();

  const requests = subs.slice(0, 3).map((sub, idx) => {
    const term = terms[idx % terms.length];
    return searchRedditPosts({ query: term, subreddit: sub, size: 6, afterEpoch: after, signal }).then((data) => ({
      sub,
      data,
    }));
  });

  const settled = await Promise.allSettled(requests);
  const headlines = [];
  const snippets = [];
  const seenUrls = new Set();

  for (const res of settled) {
    if (res.status !== 'fulfilled') continue;
    const { sub, data } = res.value;
    const list = Array.isArray(data) ? data : [];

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
          platform: 'Reddit',
          content: combined.slice(0, 800),
          query: `r/${sub}`,
          postedAt: epochToIso(post.created_utc),
          engagement: {
            score: Number(post.score) || 0,
            comments: Number(post.num_comments) || 0,
          },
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
