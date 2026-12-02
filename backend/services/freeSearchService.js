import { matchSubredditsForNiche } from './industryCatalog.js';
import {
  mineAppStoreLowStarReviews,
  mineWordPressPluginGaps,
} from './reviewMinerService.js';
import {
  createAbortError,
  fetchJsonSafe,
  inferPlatformFromUrl,
  stripHtml,
} from './webFetchUtils.js';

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
  'pricing',
  'switched from',
  'anyone recommend',
];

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
  'willing to pay',
  'switched to',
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
  if (text.length >= 160) score += 2;
  if (lower.includes('?')) score += 1;
  return score;
}

function simplifySearchQuery(niche, maxWords = 3) {
  const words = String(niche || '')
    .trim()
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  return words.slice(0, maxWords).join(' ');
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
    platform: 'Reddit',
    redditPostId: post.id ? String(post.id) : null,
    content: combined.slice(0, 900),
    query: queryLabel,
    painScore,
  });
}

async function searchRedditViaPullPush(niche, subreddits, signal, deep = true) {
  const clean = simplifySearchQuery(niche);
  const encodedNiche = encodeURIComponent(clean);
  const altQuery = encodeURIComponent(`${clean} alternative`);

  const requests = [
    fetchJsonSafe(
      `https://api.pullpush.io/reddit/search/submission/?q=${encodedNiche}&size=${deep ? 20 : 12}`,
      { signal }
    ).then((data) => ({ kind: 'sub', label: `Reddit: ${clean}`, data })),
    fetchJsonSafe(
      `https://api.pullpush.io/reddit/search/comment/?q=${encodedNiche}&size=${deep ? 20 : 12}`,
      { signal }
    ).then((data) => ({ kind: 'comment', label: `Reddit Comments: ${clean}`, data })),
  ];

  if (deep) {
    requests.push(
      fetchJsonSafe(
        `https://api.pullpush.io/reddit/search/submission/?q=${altQuery}&size=12`,
        { signal }
      ).then((data) => ({ kind: 'sub', label: `Reddit Alternatives: ${clean}`, bonus: 2, data }))
    );
  }

  const painTerms = ['spreadsheet', 'frustrating', 'manual', 'software', 'expensive'];
  const maxSubs = deep ? Math.min(subreddits.length, 4) : Math.min(subreddits.length, 2);
  for (let i = 0; i < maxSubs; i++) {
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
          platform: 'Reddit',
          content: body.slice(0, 900),
          query: label,
          painScore,
        });
      }
    }
  }

  return items;
}

async function searchHackerNews(niche, signal, deep = true) {
  const clean = simplifySearchQuery(niche);
  const requests = [
    fetchJsonSafe(
      `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(clean)}&tags=story&hitsPerPage=${deep ? 14 : 8}`,
      { signal }
    ).then((data) => ({ tag: 'story', data })),
  ];

  if (deep) {
    requests.push(
      fetchJsonSafe(
        `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(clean)}&tags=comment&hitsPerPage=14`,
        { signal }
      ).then((data) => ({ tag: 'comment', data }))
    );
  }

  const settled = await Promise.allSettled(requests);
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

      const objectId = hit.objectID ? String(hit.objectID) : null;
      const url = objectId
        ? `https://news.ycombinator.com/item?id=${objectId}`
        : hit.url || '';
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
      });
    }
  }

  return items;
}

async function searchStackExchangeNetwork(niche, signal, deep = true) {
  const clean = simplifySearchQuery(niche);
  const seQuery = encodeURIComponent(clean);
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
        `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&q=${seQuery}&site=${site}&pagesize=${deep ? 6 : 5}&filter=withbody`,
        { signal }
      ).then((data) => ({ label, bonus, data }))
    )
  );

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

      const painScore = scorePainSignal(combined) + bonus + (q.score >= 3 ? 2 : 0);
      if (painScore < 2) continue;

      items.push({
        title: title || `${label} Question`,
        url: q.link,
        platform: label,
        content: combined.slice(0, 900),
        query: `${label}: ${clean}`,
        painScore,
      });
    }
  }

  return items;
}

async function searchGitHubIssuesAndRepos(niche, signal, deep = true) {
  const clean = simplifySearchQuery(niche);
  const ghIssueQuery = encodeURIComponent(`${clean} workaround is:issue`);
  const ghRepoQuery = encodeURIComponent(`${clean}`);

  const requests = [
    fetchJsonSafe(
      `https://api.github.com/search/issues?q=${ghIssueQuery}&per_page=${deep ? 8 : 5}`,
      { signal }
    ).then((data) => ({ kind: 'issue', data })),
  ];

  if (deep) {
    requests.push(
      fetchJsonSafe(
        `https://api.github.com/search/repositories?q=${ghRepoQuery}&sort=stars&order=desc&per_page=6`,
        { signal }
      ).then((data) => ({ kind: 'repo', data }))
    );
  }

  const settled = await Promise.allSettled(requests);
  const items = [];

  for (const outcome of settled) {
    if (outcome.status !== 'fulfilled') continue;
    const { kind, data } = outcome.value;
    const list = Array.isArray(data?.items) ? data.items : [];

    if (kind === 'issue') {
      for (const issue of list) {
        const title = stripHtml(issue.title || '');
        const body = stripHtml(issue.body || '');
        const combined = body ? `${title} — ${body}` : title;
        if (!issue.html_url || combined.length < 75) continue;

        const painScore = scorePainSignal(combined) + (issue.comments >= 5 ? 2 : 0);
        if (painScore < 3) continue;

        items.push({
          title: title || 'GitHub Issue',
          url: issue.html_url,
          platform: 'GitHub',
          content: combined.slice(0, 900),
          query: `GitHub Issues: ${clean}`,
          painScore,
        });
      }
    } else {
      for (const repo of list) {
        const stars = Number(repo.stargazers_count) || 0;
        const desc = stripHtml(repo.description || '');
        if (!repo.html_url || stars < 50 || desc.length < 25) continue;

        items.push({
          title: `[GitHub OSS · ${stars.toLocaleString()}★] ${repo.full_name}`,
          url: repo.html_url,
          platform: 'GitHub',
          content: `Existing open-source alternative: ${repo.full_name} (${stars.toLocaleString()} stars, ${repo.open_issues_count || 0} open issues): ${desc}`.slice(0, 750),
          query: `GitHub Existing Tools: ${clean}`,
          painScore: Math.min(7, 3 + Math.floor(Math.log10(stars))),
        });
      }
    }
  }

  return items;
}

async function searchDevToAndNpm(niche, signal, deep = true) {
  if (!deep) return [];
  const words = String(niche || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  const primaryTag = words[0] || 'saas';
  const clean = simplifySearchQuery(niche);

  const [devToRes, npmRes] = await Promise.allSettled([
    fetchJsonSafe(
      `https://dev.to/api/articles?tag=${encodeURIComponent(primaryTag)}&per_page=8`,
      { signal }
    ),
    fetchJsonSafe(
      `https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(clean)}&size=5`,
      { signal }
    ),
  ]);

  const items = [];

  if (devToRes.status === 'fulfilled' && Array.isArray(devToRes.value)) {
    for (const art of devToRes.value) {
      const title = stripHtml(art.title || '');
      const desc = stripHtml(art.description || '');
      const combined = `${title} — ${desc}`;
      if (!art.url || combined.length < 60) continue;
      if (SPAM_PATTERNS.some((p) => combined.toLowerCase().includes(p))) continue;

      const painScore = scorePainSignal(combined) + (art.positive_reactions_count >= 20 ? 2 : 0);
      if (painScore < 2) continue;

      items.push({
        title,
        url: art.url,
        platform: 'Dev.to',
        content: `[Dev.to · ${art.positive_reactions_count || 0} reactions] ${combined}`.slice(0, 850),
        query: `Dev.to (${primaryTag}): ${clean}`,
        painScore,
      });
    }
  }

  if (npmRes.status === 'fulfilled' && Array.isArray(npmRes.value?.objects)) {
    for (const entry of npmRes.value.objects) {
      const pkg = entry?.package;
      if (!pkg?.name || !pkg?.description) continue;
      const pkgScore = Math.round((entry?.score?.final || 0) * 10);
      if (pkgScore < 4) continue;
      items.push({
        title: `[npm tool] ${pkg.name}`,
        url: pkg.links?.npm || `https://www.npmjs.com/package/${pkg.name}`,
        platform: 'npm Registry',
        content: `Developer/automation package "${pkg.name}": ${stripHtml(pkg.description)}`.slice(0, 650),
        query: `npm Registry: ${clean}`,
        painScore: 4,
      });
    }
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
      fetchJsonSafe(
        `https://api.pullpush.io/reddit/search/comment/?link_id=${encodeURIComponent(item.redditPostId)}&size=8`,
        { signal, timeoutMs: 7000 }
      )
        .then((data) => ({ item, comments: data?.data || [], kind: 'reddit' }))
        .catch(() => null)
    ),
    ...topHn.map((item) =>
      fetchJsonSafe(
        `https://hn.algolia.com/api/v1/items/${encodeURIComponent(item.hnObjectId)}`,
        { signal, timeoutMs: 7000 }
      )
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
    pool.sort((a, b) => b.painScore - a.painScore);
  }

  const selected = [];
  const seenUrls = new Set();

  // Pass 1: Take up to 2 best items from every platform present for diversity
  for (let round = 0; round < 2; round++) {
    for (const pool of byPlatform.values()) {
      const candidate = pool[round];
      if (!candidate || seenUrls.has(candidate.url)) continue;
      seenUrls.add(candidate.url);
      selected.push(candidate);
      if (selected.length >= maxSnippets) break;
    }
    if (selected.length >= maxSnippets) break;
  }

  // Pass 2: Fill remaining capacity globally by highest painScore
  if (selected.length < maxSnippets) {
    const remaining = [...allItems].sort((a, b) => b.painScore - a.painScore);
    for (const candidate of remaining) {
      if (seenUrls.has(candidate.url)) continue;
      seenUrls.add(candidate.url);
      selected.push(candidate);
      if (selected.length >= maxSnippets) break;
    }
  }

  const platformCounts = {};
  for (const s of selected) {
    const p = s.platform || inferPlatformFromUrl(s.url, s.query);
    platformCounts[p] = (platformCounts[p] || 0) + 1;
  }

  return {
    selected,
    platformsSearched: Object.keys(platformCounts),
    platformCounts,
  };
}

/**
 * Search 8 open platforms + optional Stage-2 comment-thread drill-down with ZERO API credits.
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
      label: 'Reddit Posts & Subreddits (PullPush)',
      fn: () => searchRedditViaPullPush(niche, matchedSubs, signal, deep),
    },
    {
      label: 'Hacker News Stories & Comments',
      fn: () => searchHackerNews(niche, signal, deep),
    },
    {
      label: 'StackExchange (SoftwareRecs, WebApps, Freelancing)',
      fn: () => searchStackExchangeNetwork(niche, signal, deep),
    },
    {
      label: 'GitHub Issues & Repositories',
      fn: () => searchGitHubIssuesAndRepos(niche, signal, deep),
    },
    {
      label: 'Apple App Store 1–3★ Reviews',
      fn: () => mineAppStoreLowStarReviews(niche, signal, { deep }),
    },
    {
      label: 'WordPress Plugin Directory Gaps',
      fn: () => mineWordPressPluginGaps(niche, signal, { deep }),
    },
  ];

  if (deep) {
    sources.push({
      label: 'Dev.to & npm Ecosystem',
      fn: () => searchDevToAndNpm(niche, signal, true),
    });
  }

  const allItems = [];
  const seenUrls = new Set();
  const errors = [];
  let completed = 0;
  const totalSteps = sources.length + (deep ? 1 : 0);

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
            total: totalSteps,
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

  if (allItems.length === 0 && errors.length >= sources.length) {
    const error = new Error(`Free web search failed across all sources: ${errors[0]}`);
    error.statusCode = 502;
    throw error;
  }

  const maxSnippets = deep ? 28 : 14;
  const { selected, platformsSearched, platformCounts } = selectBalancedSnippets(
    allItems,
    maxSnippets
  );

  const snippets = selected.map(({ title, url, content, query, platform }) => ({
    title,
    url,
    content,
    query,
    platform,
  }));

  return {
    snippets,
    creditsUsed: 0,
    queriesExecuted: completed,
    sourceEngine: 'free',
    researchDepth: deep ? 'deep' : 'standard',
    platformsSearched,
    platformCounts,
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
          platform: 'Reddit',
          content: combined.slice(0, 800),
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
