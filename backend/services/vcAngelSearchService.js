import { isRelevantToNiche, nicheTokens, selectBalancedSnippets, toSnippet } from './freeSearchService.js';
import { tavilyPost } from './tavilyService.js';
import { createAbortError, fetchJsonSafe, stripHtml, withTimeoutSignal } from './webFetchUtils.js';

const YC_ALL_COMPANIES_URL = 'https://yc-oss.github.io/api/companies/all.json';
const TC_VENTURE_RSS_URL = 'https://techcrunch.com/category/venture/feed/';
const CRUNCHBASE_NEWS_RSS_URL = 'https://news.crunchbase.com/feed/';
const SEC_FORM_D_URL = 'https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=D&count=40&output=atom';

const YC_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
let ycCache = { companies: null, fetchedAt: 0 };

function decodeXmlEntities(text) {
  const unescaped = String(text || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#8217;|&#39;|&#x27;/g, "'")
    .replace(/&#8220;|&#8221;/g, '"')
    .replace(/&#8211;|&#8212;/g, '-');
  return stripHtml(unescaped);
}

export function parseRssItems(xmlText = '') {
  const xml = String(xmlText || '');
  const items = [];
  const itemMatches = xml.matchAll(/<(?:item|entry)\b[^>]*>([\s\S]*?)<\/(?:item|entry)>/gi);
  for (const match of itemMatches) {
    const block = match[1];
    const title = decodeXmlEntities((block.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
    const linkMatch =
      block.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*\/?>/i) || block.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i);
    const link = decodeXmlEntities(linkMatch ? linkMatch[1] : '').trim();
    const descMatch =
      block.match(/<description\b[^>]*>([\s\S]*?)<\/description>/i) ||
      block.match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/i);
    const description = decodeXmlEntities(descMatch ? descMatch[1] : '');
    const dateMatch =
      block.match(/<pubDate\b[^>]*>([\s\S]*?)<\/pubDate>/i) || block.match(/<updated\b[^>]*>([\s\S]*?)<\/updated>/i);
    const pubDateRaw = decodeXmlEntities(dateMatch ? dateMatch[1] : '');
    const parsedDate = pubDateRaw ? new Date(pubDateRaw) : null;
    const postedAt = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate.toISOString() : null;

    if (title && /^https?:\/\//i.test(link)) {
      items.push({ title, url: link, description, postedAt });
    }
  }
  return items;
}

async function fetchTextSafe(url, { signal, timeoutMs = 8500, headers = {} } = {}) {
  const t = withTimeoutSignal(signal, timeoutMs);
  try {
    const response = await fetch(url, {
      signal: t.signal,
      headers: {
        'User-Agent': 'PainPointRadar/1.0 (personal market research; contact@painpointradar.local)',
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
        ...headers,
      },
    });
    if (!response.ok) {
      const error = new Error(`HTTP ${response.status}`);
      error.status = response.status;
      throw error;
    }
    return await response.text();
  } catch (err) {
    if (signal?.aborted) throw createAbortError();
    throw err;
  } finally {
    t.cleanup();
  }
}

async function getYcCompanies(signal) {
  if (ycCache.companies && Date.now() - ycCache.fetchedAt < YC_CACHE_TTL_MS) {
    return ycCache.companies;
  }
  const raw = await fetchJsonSafe(YC_ALL_COMPANIES_URL, { signal, timeoutMs: 12000, cache: false });
  if (!Array.isArray(raw)) return [];
  const compact = raw
    .filter((c) => c?.name && (c?.one_liner || c?.long_description))
    .map((c) => ({
      name: String(c.name).trim(),
      slug: String(c.slug || '').trim(),
      one_liner: stripHtml(c.one_liner || ''),
      long_description: stripHtml(c.long_description || '').slice(0, 340),
      industry: String(c.industry || '').trim(),
      subindustry: String(c.subindustry || '').trim(),
      tags: Array.isArray(c.tags) ? c.tags.slice(0, 5) : [],
      batch: String(c.batch || '').trim(),
      status: String(c.status || '').trim(),
      team_size: Number(c.team_size) || 0,
      website: /^https?:\/\//i.test(String(c.website || '')) ? String(c.website).trim() : '',
    }));
  ycCache = { companies: compact, fetchedAt: Date.now() };
  return compact;
}

async function searchYcCompaniesForNiche(niche, signal, deep = true) {
  const companies = await getYcCompanies(signal);
  const tokens = nicheTokens(niche);
  if (tokens.length === 0) return [];

  const scored = [];
  for (const c of companies) {
    const haystack =
      `${c.name} ${c.one_liner} ${c.long_description} ${c.industry} ${c.subindustry} ${c.tags.join(' ')}`.toLowerCase();
    let hits = 0;
    for (const tok of tokens) {
      if (haystack.includes(tok)) hits += 1;
    }
    if (hits === 0) continue;

    // Prefer startups in SaaS / B2B / SMB workflows; score inactive ("VC Graveyard") slightly higher for solo clones.
    const b2bBonus = /\b(b2b|saas|automation|workflow|invoice|scheduling|crm|shopify|agency|compliance)\b/i.test(
      haystack
    )
      ? 2
      : 0;
    const graveyardBonus = c.status === 'Inactive' ? 2 : 0;
    const score = hits * 4 + b2bBonus + graveyardBonus + (c.long_description.length > 60 ? 1 : 0);

    const lensLabel = c.status === 'Inactive' ? 'VC Graveyard · Demand-Validated' : 'VC Funded · Unbundle for SMBs';
    const ycUrl = c.slug ? `https://www.ycombinator.com/companies/${c.slug}` : c.website;
    if (!ycUrl) continue;

    scored.push({
      title: `[YC ${c.batch || 'Startup'} · ${c.status || 'Active'}] ${c.name} — ${c.one_liner}`,
      url: ycUrl,
      platform: 'YC Startups',
      content:
        `[${lensLabel} | ${c.subindustry || c.industry || 'Software'} | Team ~${c.team_size || '?'}] ${c.name}: ${c.one_liner}. ${c.long_description}`.slice(
          0,
          950
        ),
      query: `YC Startups: ${niche}`,
      painScore: score,
    });
  }

  scored.sort((a, b) => b.painScore - a.painScore);
  return scored.slice(0, deep ? 10 : 5);
}

async function searchHnLaunchAndSeed(niche, signal, deep = true) {
  const tokens = nicheTokens(niche);
  const clean = tokens.slice(0, 3).join(' ') || String(niche || '').trim();
  const queries = [`Launch HN ${clean}`, `${clean} seed raised YC`];

  const settled = await Promise.allSettled(
    queries.map((q) =>
      fetchJsonSafe(
        `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(q)}&tags=story&hitsPerPage=${deep ? 10 : 5}`,
        { signal }
      )
    )
  );

  const items = [];
  const seen = new Set();
  for (const outcome of settled) {
    if (outcome.status !== 'fulfilled') continue;
    const hits = Array.isArray(outcome.value?.hits) ? outcome.value.hits : [];
    for (const hit of hits) {
      const id = hit.objectID ? String(hit.objectID) : null;
      const url = id ? `https://news.ycombinator.com/item?id=${id}` : hit.url || '';
      if (!url || seen.has(url)) continue;
      const title = stripHtml(hit.title || '');
      const text = stripHtml(hit.story_text || '');
      const combined = text ? `${title} — ${text}` : title;
      if (combined.length < 40 || !isRelevantToNiche(combined, niche)) continue;
      seen.add(url);

      items.push({
        title,
        url,
        platform: 'Hacker News',
        hnObjectId: id,
        postedAt: hit.created_at || null,
        engagement: {
          score: Number(hit.points) || 0,
          comments: Number(hit.num_comments) || 0,
        },
        content: combined.slice(0, 900),
        query: `VC / Launch HN: ${clean}`,
        painScore: 4 + (hit.points >= 20 ? 2 : 0) + (hit.num_comments >= 10 ? 2 : 0),
      });
    }
  }

  // Enrich top 3 HN Launch / funding discussions with real buyer & engineer comments.
  const topIds = items.filter((it) => it.hnObjectId).slice(0, deep ? 3 : 1);
  const trees = await Promise.allSettled(
    topIds.map((it) =>
      fetchJsonSafe(`https://hn.algolia.com/api/v1/items/${encodeURIComponent(it.hnObjectId)}`, {
        signal,
        timeoutMs: 7000,
      }).then((tree) => ({ it, tree }))
    )
  );
  for (const res of trees) {
    if (res.status !== 'fulfilled') continue;
    const { it, tree } = res.value;
    const replies = (tree?.children || [])
      .map((c) => stripHtml(c?.text || ''))
      .filter((txt) => txt.length >= 45)
      .slice(0, 3)
      .map((txt) => txt.slice(0, 220));
    if (replies.length > 0) {
      it.content = `${it.content} | Buyer/Founder replies: ${replies.join(' / ')}`.slice(0, 1200);
      it.painScore += 2;
    }
  }

  return items;
}

async function searchVentureFeeds(niche, signal) {
  const feeds = [
    { url: TC_VENTURE_RSS_URL, platform: 'TechCrunch Venture' },
    { url: CRUNCHBASE_NEWS_RSS_URL, platform: 'Crunchbase News' },
    { url: SEC_FORM_D_URL, platform: 'SEC Form D' },
  ];

  const settled = await Promise.allSettled(
    feeds.map(async (f) => ({
      platform: f.platform,
      items: parseRssItems(await fetchTextSafe(f.url, { signal })),
    }))
  );

  const tokens = nicheTokens(niche);
  const collected = [];
  for (const res of settled) {
    if (res.status !== 'fulfilled') continue;
    const { platform, items } = res.value;
    for (const entry of items) {
      const combined = `${entry.title} — ${entry.description}`;
      const hits = tokens.filter((t) => combined.toLowerCase().includes(t)).length;
      const b2bHint = /\b(saas|software|startup|seed|series a|automation|b2b|workflow|platform|tool)\b/i.test(combined);
      if (hits === 0 && (platform === 'SEC Form D' || !b2bHint)) continue;
      if (hits === 0) continue;

      collected.push({
        title: `[${platform}] ${entry.title}`,
        url: entry.url,
        platform,
        postedAt: entry.postedAt,
        content: `${entry.title} — ${entry.description}`.slice(0, 900),
        query: `${platform}: ${niche}`,
        painScore: hits * 4 + (b2bHint ? 2 : 0),
      });
    }
  }
  return collected;
}

async function searchVcThesisViaTavily(niche, signal) {
  const apiKey = process.env.TAVILY_API_KEY?.trim();
  if (!apiKey || apiKey === 'your_tavily_api_key_here') return { items: [], creditsUsed: 0 };

  const clean = nicheTokens(niche).slice(0, 3).join(' ') || String(niche || '').trim();
  try {
    const data = await tavilyPost(
      {
        api_key: apiKey,
        query: `(site:ycombinator.com/rfs OR site:news.crunchbase.com OR site:a16z.com OR site:nfx.com) "${clean}" startup OR SaaS`,
        search_depth: 'basic',
        max_results: 6,
        include_answer: false,
        include_raw_content: false,
        include_usage: true,
      },
      { signal }
    );
    const creditsUsed = Number.isFinite(Number(data?.usage?.credits)) ? Number(data.usage.credits) : 1;
    const results = Array.isArray(data?.results) ? data.results : [];
    return {
      creditsUsed,
      items: results
        .filter((r) => r?.url && r?.content)
        .map((r) => ({
          title: stripHtml(r.title || 'VC Market Thesis'),
          url: r.url,
          platform: r.url.includes('ycombinator.com/rfs') ? 'YC RFS' : 'VC Thesis',
          content: String(r.content || '').slice(0, 950),
          query: `VC Thesis: ${clean}`,
          painScore: 6,
        })),
    };
  } catch {
    return { items: [], creditsUsed: 0 };
  }
}

/**
 * Search open VC, angel & startup-funding sources (YC Startups OSS dataset, Launch HN,
 * TechCrunch Venture RSS, Crunchbase News RSS, SEC Form D, and optional Tavily RFS/VC thesis search).
 */
export async function searchVcAndAngelSignals(niche, options = {}) {
  const { signal, onQueryComplete, includeTavily = false } = options;
  const deep = (options.researchDepth || 'deep') !== 'standard';
  if (signal?.aborted) throw createAbortError();

  let creditsUsed = 0;
  const sources = [
    { label: 'YC Open Startup Dataset', fn: () => searchYcCompaniesForNiche(niche, signal, deep) },
    { label: 'Launch HN & Seed Discussions', fn: () => searchHnLaunchAndSeed(niche, signal, deep) },
    { label: 'TechCrunch Venture, Crunchbase News & SEC Form D', fn: () => searchVentureFeeds(niche, signal) },
  ];

  if (includeTavily) {
    sources.push({
      label: 'YC Requests for Startups & VC Theses (Tavily)',
      fn: async () => {
        const res = await searchVcThesisViaTavily(niche, signal);
        creditsUsed += res.creditsUsed || 0;
        return res.items;
      },
    });
  }

  const allItems = [];
  const seenUrls = new Set();
  const sourceStatus = [];
  let completed = 0;

  await Promise.allSettled(
    sources.map(async (source) => {
      let added = 0;
      try {
        const found = await source.fn();
        for (const item of found) {
          if (!item?.url || seenUrls.has(item.url)) continue;
          seenUrls.add(item.url);
          allItems.push(item);
          added += 1;
        }
        sourceStatus.push({ source: source.label, ok: true, count: added, error: null });
      } catch (err) {
        if (err?.name === 'AbortError' || signal?.aborted) throw err;
        sourceStatus.push({ source: source.label, ok: false, count: 0, error: err?.message || 'failed' });
      } finally {
        completed += 1;
        if (typeof onQueryComplete === 'function' && !signal?.aborted) {
          onQueryComplete({
            completed,
            total: sources.length,
            query: source.label,
            creditsUsed,
            snippetsFound: allItems.length,
          });
        }
      }
    })
  );

  if (signal?.aborted) throw createAbortError();

  const maxSnippets = deep ? 24 : 12;
  const { selected, platformsSearched, platformCounts } = selectBalancedSnippets(allItems, maxSnippets);

  return {
    snippets: selected.map(toSnippet),
    creditsUsed,
    queriesExecuted: completed,
    sourceEngine: 'vc',
    researchDepth: deep ? 'deep' : 'standard',
    platformsSearched,
    platformCounts,
    sourceStatus,
  };
}
