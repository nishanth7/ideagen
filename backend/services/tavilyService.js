import { inferPlatformFromUrl } from './webFetchUtils.js';

const TAVILY_SEARCH_ENDPOINT = 'https://api.tavily.com/search';
const TAVILY_USAGE_ENDPOINT = 'https://api.tavily.com/usage';

/**
 * Build high-intent pain-point & review-gap search queries for a given niche.
 * @param {string} niche
 * @param {boolean} [deep]
 * @returns {string[]}
 */
export function buildPainPointQueries(niche, deep = true) {
  const cleanNiche = niche.trim();
  const base = [
    `site:reddit.com "${cleanNiche}" "is there a tool" OR "I wish there was"`,
    `site:reddit.com "${cleanNiche}" "frustrating" OR "hate doing" OR "spreadsheet"`,
    `"${cleanNiche}" "alternative to" OR "too expensive" OR "switched from"`,
  ];
  if (deep) {
    base.push(
      `(site:g2.com OR site:capterra.com OR site:trustpilot.com OR site:producthunt.com) "${cleanNiche}" software cons OR missing OR pricing`
    );
  }
  return base;
}

function createAbortError() {
  const error = new Error('Scan stopped by user.');
  error.name = 'AbortError';
  error.statusCode = 499;
  return error;
}

/**
 * Query Tavily Search API across high-intent pain-point queries with progress & abort support.
 * @param {string} niche
 * @param {{ signal?: AbortSignal, onQueryComplete?: (info: { completed: number, total: number, query: string, creditsUsed: number, snippetsFound: number }) => void }} [options]
 */
export async function searchPainPoints(niche, options = {}) {
  const { signal, onQueryComplete } = options;

  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey || apiKey === 'your_tavily_api_key_here') {
    const error = new Error('TAVILY_API_KEY is missing or not configured in .env');
    error.statusCode = 500;
    throw error;
  }

  if (signal?.aborted) {
    throw createAbortError();
  }

  const deep = (options.researchDepth || 'deep') !== 'standard';
  const queries = buildPainPointQueries(niche, deep);
  const snippets = [];
  const seenUrls = new Set();
  const errors = [];
  let completed = 0;
  let creditsUsed = 0;

  const settled = await Promise.allSettled(
    queries.map(async (query) => {
      const response = await fetch(TAVILY_SEARCH_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        signal,
        body: JSON.stringify({
          api_key: apiKey,
          query,
          search_depth: deep ? 'advanced' : 'basic',
          max_results: deep ? 8 : 5,
          include_answer: false,
          include_raw_content: false,
          include_usage: true,
        }),
      });

      if (!response.ok) {
        const bodyText = await response.text().catch(() => '');
        throw new Error(`Tavily API error (${response.status}): ${bodyText || response.statusText}`);
      }

      const data = await response.json();
      const queryCredits = Number.isFinite(Number(data?.usage?.credits))
        ? Number(data.usage.credits)
        : 1;
      creditsUsed += queryCredits;

      const results = Array.isArray(data?.results) ? data.results : [];
      for (const item of results) {
        if (!item?.url || !item?.content || seenUrls.has(item.url)) {
          continue;
        }
        seenUrls.add(item.url);
        snippets.push({
          title: item.title || '',
          url: item.url || '',
          platform: inferPlatformFromUrl(item.url, query),
          content: String(item.content || '').slice(0, 1100),
          query,
        });
      }

      completed += 1;
      if (typeof onQueryComplete === 'function' && !signal?.aborted) {
        onQueryComplete({
          completed,
          total: queries.length,
          query,
          creditsUsed,
          snippetsFound: snippets.length,
        });
      }

      return results.length;
    })
  );

  if (signal?.aborted) {
    throw createAbortError();
  }

  for (const outcome of settled) {
    if (outcome.status === 'rejected') {
      if (outcome.reason?.name === 'AbortError') {
        throw createAbortError();
      }
      errors.push(outcome.reason?.message || 'Unknown Tavily request error');
    }
  }

  if (snippets.length === 0 && errors.length === queries.length) {
    const error = new Error(`All Tavily searches failed: ${errors[0]}`);
    error.statusCode = 502;
    throw error;
  }

  const platformCounts = {};
  for (const s of snippets) {
    const p = s.platform || 'Web Search';
    platformCounts[p] = (platformCounts[p] || 0) + 1;
  }

  return {
    snippets,
    creditsUsed,
    queriesExecuted: completed,
    researchDepth: deep ? 'deep' : 'standard',
    platformsSearched: Object.keys(platformCounts),
    platformCounts,
  };
}

/**
 * Run a single focused Tavily web lookup for competitor tools, G2/Capterra alternatives & pricing.
 * No-ops cleanly if TAVILY_API_KEY is missing.
 */
export async function searchCompetitorWebWithTavily(query, { signal } = {}) {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey || apiKey === 'your_tavily_api_key_here') {
    return { items: [], creditsUsed: 0 };
  }

  try {
    const response = await fetch(TAVILY_SEARCH_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        api_key: apiKey,
        query: `"${query}" software alternatives pricing G2 OR Capterra`,
        search_depth: 'basic',
        max_results: 6,
        include_answer: false,
        include_raw_content: false,
        include_usage: true,
      }),
    });
    if (!response.ok) return { items: [], creditsUsed: 0 };
    const data = await response.json();
    const creditsUsed = Number.isFinite(Number(data?.usage?.credits))
      ? Number(data.usage.credits)
      : 1;
    const results = Array.isArray(data?.results) ? data.results : [];
    return {
      creditsUsed,
      items: results
        .filter((r) => r?.url && r?.content)
        .map((r) => ({
          source: inferPlatformFromUrl(r.url, 'Tavily'),
          name: r.title || r.url,
          url: r.url,
          summary: String(r.content || '').slice(0, 400),
        })),
    };
  } catch {
    return { items: [], creditsUsed: 0 };
  }
}

/**
 * Fetch live Tavily account credit usage and plan limits from GET /usage.
 */
export async function getTavilyAccountUsage() {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey || apiKey === 'your_tavily_api_key_here') {
    return null;
  }

  try {
    const response = await fetch(TAVILY_USAGE_ENDPOINT, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
    });

    if (!response.ok) {
      return null;
    }

    const data = await response.json();
    return {
      keyUsage: data?.key?.usage ?? null,
      keyLimit: data?.key?.limit ?? null,
      accountPlan: data?.account?.current_plan ?? null,
      planUsage: data?.account?.plan_usage ?? null,
      planLimit: data?.account?.plan_limit ?? null,
    };
  } catch {
    return null;
  }
}
