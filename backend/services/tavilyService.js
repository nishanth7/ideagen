import {
  createAbortError,
  createTimeoutError,
  inferPlatformFromUrl,
  withRetry,
  withTimeoutSignal,
} from './webFetchUtils.js';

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
    `site:reddit.com "${cleanNiche}" ("is there a tool" OR "is there a saas" OR "currently paying for")`,
    `site:reddit.com "${cleanNiche}" ("alternative to" OR "switched from" OR "hired a va" OR "spreadsheet")`,
    `"${cleanNiche}" ("too expensive" OR "looking for an alternative" OR "budget for")`,
  ];
  if (deep) {
    base.push(
      `(site:g2.com OR site:capterra.com OR site:trustpilot.com OR site:producthunt.com) "${cleanNiche}" software cons OR missing OR pricing`
    );
  }
  return base;
}

const TAVILY_TIMEOUT_MS = 30_000;

/**
 * POST to Tavily with a hard timeout and retry on 429/5xx (failed calls are not billed).
 */
export async function tavilyPost(body, { signal, timeoutMs = TAVILY_TIMEOUT_MS } = {}) {
  return withRetry(
    async () => {
      const t = withTimeoutSignal(signal, timeoutMs);
      try {
        const response = await fetch(TAVILY_SEARCH_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: t.signal,
          body: JSON.stringify(body),
        });
        if (!response.ok) {
          const bodyText = await response.text().catch(() => '');
          const error = new Error(
            `Tavily API error (${response.status}): ${bodyText.slice(0, 200) || response.statusText}`
          );
          error.status = response.status;
          throw error;
        }
        return await response.json();
      } catch (err) {
        if (signal?.aborted) throw createAbortError();
        if (t.didTimeout()) throw createTimeoutError('Tavily search', timeoutMs);
        throw err;
      } finally {
        t.cleanup();
      }
    },
    { retries: 1, baseDelayMs: 1200, signal }
  );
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
      const data = await tavilyPost(
        {
          api_key: apiKey,
          query,
          search_depth: deep ? 'advanced' : 'basic',
          max_results: deep ? 8 : 5,
          include_answer: false,
          include_raw_content: false,
          include_usage: true,
        },
        { signal }
      );
      const queryCredits = Number.isFinite(Number(data?.usage?.credits)) ? Number(data.usage.credits) : 1;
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
          postedAt: item.published_date ? new Date(item.published_date).toISOString() : null,
          painScore: 6,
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
    sourceStatus: [
      {
        source: 'Tavily Web Search',
        ok: errors.length < queries.length,
        count: snippets.length,
        error: errors.length ? `${errors.length}/${queries.length} queries failed: ${errors[0]}` : null,
      },
    ],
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
    const data = await tavilyPost(
      {
        api_key: apiKey,
        query: `"${query}" software alternatives pricing G2 OR Capterra`,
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
      signal: AbortSignal.timeout(5000),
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
