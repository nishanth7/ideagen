const TAVILY_SEARCH_ENDPOINT = 'https://api.tavily.com/search';
const TAVILY_USAGE_ENDPOINT = 'https://api.tavily.com/usage';

/**
 * Build 3 high-intent pain-point search queries for a given niche.
 * @param {string} niche
 * @returns {string[]}
 */
export function buildPainPointQueries(niche) {
  const cleanNiche = niche.trim();
  return [
    `site:reddit.com "${cleanNiche}" "is there a tool" OR "I wish there was"`,
    `site:reddit.com "${cleanNiche}" "frustrating" OR "hate doing"`,
    `"${cleanNiche}" "alternative to" OR "too expensive"`,
  ];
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

  const queries = buildPainPointQueries(niche);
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
          search_depth: 'basic',
          max_results: 5,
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
          content: item.content || '',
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

  return {
    snippets,
    creditsUsed,
    queriesExecuted: completed,
  };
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
