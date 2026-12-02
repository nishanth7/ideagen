import { searchCompetitorWebWithTavily } from './tavilyService.js';
import { canonicalUrl } from './ideaNormalizer.js';
import {
  fetchJsonSafe,
  hostnameOf,
  stripHtml,
  urlLooksAlive,
  withStackExchangeKey,
} from './webFetchUtils.js';

// Hosts that list many different products: matching on host alone proves nothing.
const AGGREGATOR_HOSTS = new Set([
  'apps.apple.com',
  'itunes.apple.com',
  'wordpress.org',
  'github.com',
  'reddit.com',
  'news.ycombinator.com',
  'stackexchange.com',
  'softwarerecs.stackexchange.com',
  'webapps.stackexchange.com',
  'stackoverflow.com',
  'g2.com',
  'capterra.com',
  'producthunt.com',
  'trustpilot.com',
  'youtube.com',
  'medium.com',
]);

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Tag each AI-proposed competitor with how it was verified, and drop the ones
 * we cannot confirm at all (likely hallucinated):
 *  - 'live-signal': its name or exact URL appears in the live competitor signals
 *  - 'site-checked': its homepage URL responds
 * @returns {Promise<{ products: Array, dropped: Array<string> }>}
 */
export async function verifyCompetitorProducts(products = [], competitorSnippets = [], { signal } = {}) {
  const corpus = competitorSnippets
    .map((s) => `${s.name || ''} ${s.summary || ''}`)
    .join(' \n ')
    .toLowerCase();
  const snippetUrls = new Set(competitorSnippets.map((s) => canonicalUrl(s.url)).filter(Boolean));
  const snippetHosts = new Set(
    competitorSnippets.map((s) => hostnameOf(s.url)).filter((h) => h && !AGGREGATOR_HOSTS.has(h))
  );

  const results = await Promise.all(
    products.map(async (product) => {
      const name = String(product.name || '').trim();
      const nameInSignals =
        name.length >= 3 && new RegExp(`(^|[^a-z0-9])${escapeRegex(name.toLowerCase())}([^a-z0-9]|$)`).test(corpus);
      const url = product.url || '';
      const host = hostnameOf(url);
      const urlInSignals =
        Boolean(url) && (snippetUrls.has(canonicalUrl(url)) || (host && snippetHosts.has(host)));

      if (nameInSignals || urlInSignals) {
        return { ...product, verification: 'live-signal' };
      }
      if (url && (await urlLooksAlive(url, { signal }))) {
        return { ...product, verification: 'site-checked' };
      }
      return null;
    })
  );

  const verified = results.filter(Boolean);
  const dropped = products.filter((_, i) => !results[i]).map((p) => p.name);
  return { products: verified, dropped };
}

function buildSearchTermFromIdea(idea) {
  const raw = String(idea?.niche || '').trim();
  const words = raw
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  if (words.length >= 2) {
    return words.slice(0, 3).join(' ');
  }
  const pitchWords = String(idea?.proposedMicroSaaS || idea?.problemSummary || '')
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4);
  return pitchWords.slice(0, 3).join(' ') || raw || 'small business software';
}

async function searchAppStoreCompetitors(query, signal) {
  const data = await fetchJsonSafe(
    `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=software&limit=6`,
    { signal }
  );
  const results = Array.isArray(data?.results) ? data.results : [];
  const items = [];

  for (const app of results) {
    const ratings = Number(app.userRatingCount) || 0;
    const avg = Number(app.averageUserRating) || 0;
    const price = app.formattedPrice || 'Free';
    const desc = stripHtml(app.description || '').slice(0, 260);
    items.push({
      source: 'App Store',
      name: app.trackName || 'App',
      url: app.trackViewUrl || '',
      summary: `App Store (${app.sellerName || 'Vendor'}) | Price: ${price} | Rating: ${avg.toFixed(1)}★ (${ratings.toLocaleString()} reviews) | ${desc}`,
    });
  }

  // Pull real 1-3★ user complaints for top 2 apps to uncover verified product weaknesses
  const topApps = results.filter((a) => a.trackId).slice(0, 2);
  const reviewBatches = await Promise.allSettled(
    topApps.map((app) =>
      fetchJsonSafe(
        `https://itunes.apple.com/us/rss/customerreviews/id=${app.trackId}/sortBy=mostRecent/json`,
        { signal, timeoutMs: 6000 }
      ).then((feed) => ({ app, feed }))
    )
  );

  for (const batch of reviewBatches) {
    if (batch.status !== 'fulfilled') continue;
    const { app, feed } = batch.value;
    const entries = Array.isArray(feed?.feed?.entry) ? feed.feed.entry : [];
    const complaints = [];
    for (const e of entries) {
      const rating = Number(e?.['im:rating']?.label);
      if (!Number.isFinite(rating) || rating > 3) continue;
      const body = stripHtml(e?.content?.label || e?.title?.label || '');
      if (body.length < 40) continue;
      complaints.push(`${rating}★: ${body.slice(0, 170)}`);
      if (complaints.length >= 2) break;
    }
    if (complaints.length > 0) {
      items.push({
        source: 'App Store Reviews',
        name: `${app.trackName} User Complaints`,
        url: app.trackViewUrl || '',
        summary: `Verified low-star reviews for ${app.trackName}: ${complaints.join(' | ')}`,
      });
    }
  }

  return items;
}

async function searchWordPressCompetitors(query, signal) {
  const data = await fetchJsonSafe(
    `https://api.wordpress.org/plugins/info/1.2/?action=query_plugins&request[search]=${encodeURIComponent(query)}&request[per_page]=6`,
    { signal }
  );
  const plugins = Array.isArray(data?.plugins) ? data.plugins : [];
  return plugins
    .filter((p) => (Number(p.active_installs) || 0) >= 100)
    .slice(0, 4)
    .map((plugin) => {
      const name = stripHtml(plugin.name || plugin.slug || 'Plugin');
      const installs = Number(plugin.active_installs) || 0;
      const ratingPct = Number(plugin.rating) || 0;
      const numRatings = Number(plugin.num_ratings) || 0;
      const supportThreads = Number(plugin.support_threads) || 0;
      const resolvedThreads = Number(plugin.support_threads_resolved) || 0;
      const desc = stripHtml(plugin.short_description || '').slice(0, 220);
      return {
        source: 'WordPress Plugins',
        name,
        url: plugin.homepage || `https://wordpress.org/plugins/${plugin.slug}/`,
        summary: `WordPress Plugin | Active installs: ${installs.toLocaleString()}+ | Rating: ${(ratingPct / 20).toFixed(1)}★ (${numRatings} reviews, ${supportThreads - resolvedThreads} unresolved support threads) | ${desc}`,
      };
    });
}

async function searchGitHubCompetitors(query, signal) {
  const data = await fetchJsonSafe(
    `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=5`,
    { signal }
  );
  const repos = Array.isArray(data?.items) ? data.items : [];
  return repos
    .filter((r) => (Number(r.stargazers_count) || 0) >= 30)
    .slice(0, 4)
    .map((repo) => ({
      source: 'GitHub',
      name: repo.name || repo.full_name,
      url: repo.homepage || repo.html_url || '',
      summary: `GitHub OSS Tool: ${repo.full_name} (${(repo.stargazers_count || 0).toLocaleString()}★, ${repo.open_issues_count || 0} open issues) | ${stripHtml(repo.description || '').slice(0, 220)}`,
    }));
}

async function searchStackExchangeCompetitors(query, signal) {
  const encoded = encodeURIComponent(query);
  const settled = await Promise.allSettled([
    fetchJsonSafe(
      withStackExchangeKey(`https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&q=${encoded}&site=softwarerecs&pagesize=4&filter=withbody`),
      { signal }
    ).then((d) => ({ label: 'SoftwareRecs SE', data: d })),
    fetchJsonSafe(
      withStackExchangeKey(`https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&q=${encoded}&site=webapps&pagesize=4&filter=withbody`),
      { signal }
    ).then((d) => ({ label: 'WebApps SE', data: d })),
  ]);

  const items = [];
  for (const res of settled) {
    if (res.status !== 'fulfilled') continue;
    const { label, data } = res.value;
    for (const q of data?.items || []) {
      const title = stripHtml(q.title || '');
      const body = stripHtml(q.body || '');
      if (!q.link || !title) continue;
      items.push({
        source: label,
        name: title.slice(0, 90),
        url: q.link,
        summary: `${label}: ${title} — ${body.slice(0, 300)}`,
      });
    }
  }
  return items;
}

async function searchHackerNewsCompetitors(query, signal) {
  const data = await fetchJsonSafe(
    `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(`${query} Show HN OR pricing OR MRR OR alternative`)}&tags=story&hitsPerPage=6`,
    { signal }
  );
  const hits = Array.isArray(data?.hits) ? data.hits : [];
  const items = hits.slice(0, 4).map((hit) => ({
    source: 'Hacker News',
    objectId: hit.objectID ? String(hit.objectID) : null,
    name: stripHtml(hit.title || 'HN Discussion'),
    url: hit.url || (hit.objectID ? `https://news.ycombinator.com/item?id=${hit.objectID}` : ''),
    summary: `Hacker News (${hit.points || 0} pts, ${hit.num_comments || 0} comments): ${stripHtml(hit.story_text || hit.title || '').slice(0, 280)}`,
  }));

  // Pull top comment tree for top 2 HN discussions (often lists competitor tools + MRR!)
  const topIds = items.filter((i) => i.objectId && Number(i.objectId) > 0).slice(0, 2);
  const trees = await Promise.allSettled(
    topIds.map((it) =>
      fetchJsonSafe(
        `https://hn.algolia.com/api/v1/items/${encodeURIComponent(it.objectId)}`,
        { signal, timeoutMs: 6000 }
      ).then((tree) => ({ it, tree }))
    )
  );

  for (const t of trees) {
    if (t.status !== 'fulfilled') continue;
    const { it, tree } = t.value;
    const replies = (tree?.children || [])
      .map((c) => stripHtml(c?.text || ''))
      .filter((txt) => txt.length >= 45)
      .slice(0, 3)
      .map((txt) => txt.slice(0, 200));
    if (replies.length > 0) {
      it.summary = `${it.summary} | Comments: ${replies.join(' / ')}`.slice(0, 800);
    }
  }

  return items;
}

async function searchRedditAlternatives(query, signal) {
  const data = await fetchJsonSafe(
    `https://api.pullpush.io/reddit/search/submission/?q=${encodeURIComponent(`${query} software alternative`)}&size=8`,
    { signal }
  );
  const posts = Array.isArray(data?.data) ? data.data : [];
  const items = posts
    .map((p) => {
      const title = stripHtml(p.title || '');
      const body = stripHtml(p.selftext || '');
      if (!title || body === '[removed]' || body === '[deleted]') return null;
      return {
        source: `r/${p.subreddit || 'reddit'}`,
        postId: p.id ? String(p.id) : null,
        name: title.slice(0, 90),
        url: p.permalink ? `https://www.reddit.com${p.permalink}` : '',
        summary: `Reddit thread in r/${p.subreddit || 'reddit'}: ${title} — ${body.slice(0, 320)}`,
      };
    })
    .filter(Boolean)
    .slice(0, 4);

  // Pull top replies on top 2 Reddit "alternative to" threads (comments usually name actual tools!)
  const withIds = items.filter((it) => it.postId).slice(0, 2);
  const commentBatches = await Promise.allSettled(
    withIds.map((it) =>
      fetchJsonSafe(
        `https://api.pullpush.io/reddit/search/comment/?link_id=${encodeURIComponent(it.postId)}&size=6`,
        { signal, timeoutMs: 6000 }
      ).then((cData) => ({ it, comments: cData?.data || [] }))
    )
  );

  for (const batch of commentBatches) {
    if (batch.status !== 'fulfilled') continue;
    const { it, comments } = batch.value;
    const replies = comments
      .map((c) => stripHtml(c?.body || ''))
      .filter((txt) => txt.length >= 40 && !/\[removed\]|\[deleted\]/i.test(txt))
      .slice(0, 3)
      .map((txt) => txt.slice(0, 200));
    if (replies.length > 0) {
      it.summary = `${it.summary} | Replies recommending/critiquing tools: ${replies.join(' / ')}`.slice(0, 850);
    }
  }

  return items;
}

/**
 * Gather 7-platform live market & competitor intelligence for a specific Idea.
 * Combines App Store (+ 1–3★ complaints), WordPress installs, GitHub OSS stars,
 * SoftwareRecs/WebApps StackExchange, Hacker News (w/ comments), Reddit (w/ replies),
 * and optional Tavily G2/Capterra web search.
 */
export async function gatherLiveCompetitorSignals(
  idea,
  { signal, includeTavily = false } = {}
) {
  const searchTerm = buildSearchTermFromIdea(idea);
  const toolQueries = Array.isArray(idea?.incumbentTools)
    ? idea.incumbentTools
        .filter((t) => t && !/excel|google sheets|spreadsheet|manual/i.test(t))
        .slice(0, 2)
    : [];

  const tasks = [
    searchAppStoreCompetitors(searchTerm, signal),
    searchWordPressCompetitors(searchTerm, signal),
    searchGitHubCompetitors(searchTerm, signal),
    searchStackExchangeCompetitors(searchTerm, signal),
    searchHackerNewsCompetitors(searchTerm, signal),
    searchRedditAlternatives(searchTerm, signal),
    ...toolQueries.map((tool) => searchRedditAlternatives(tool, signal)),
  ];

  let tavilyCreditsUsed = 0;
  if (includeTavily) {
    tasks.push(
      searchCompetitorWebWithTavily(searchTerm, { signal }).then((res) => {
        tavilyCreditsUsed += res.creditsUsed || 0;
        return res.items;
      })
    );
  }

  const settled = await Promise.allSettled(tasks);
  const snippets = [];
  const seenUrls = new Set();

  for (const outcome of settled) {
    if (outcome.status !== 'fulfilled' || !Array.isArray(outcome.value)) continue;
    for (const item of outcome.value) {
      const key = `${item.source}:${item.url || item.name}`;
      if (seenUrls.has(key)) continue;
      seenUrls.add(key);
      snippets.push(item);
    }
  }

  const platformsSearched = [...new Set(snippets.map((s) => s.source))];

  return {
    searchTerm,
    snippets: snippets.slice(0, 26),
    platformsSearched,
    tavilyCreditsUsed,
  };
}
