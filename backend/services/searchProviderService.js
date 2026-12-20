import { TavilyResult } from '../models/TavilyResult.js';
import { searchPainPoints as searchWithTavily } from './tavilyService.js';
import { searchPainPointsFree, selectBalancedSnippets, toSnippet } from './freeSearchService.js';
import { searchVcAndAngelSignals } from './vcAngelSearchService.js';
import { inferPlatformFromUrl } from './webFetchUtils.js';

export const VALID_SEARCH_ENGINES = new Set(['free', 'tavily', 'hybrid', 'vc']);

export async function saveSearchResults(niche, snippets, sourceEngine = 'free') {
  if (!Array.isArray(snippets) || snippets.length === 0) {
    return [];
  }

  const now = new Date();
  const cleanNiche = niche.trim();

  await TavilyResult.bulkWrite(
    snippets.map((item) => ({
      updateOne: {
        filter: { niche: cleanNiche, url: item.url },
        update: {
          $set: {
            title: item.title || 'Untitled Discussion',
            content: item.content,
            query: item.query || '',
            sourceEngine,
            createdAt: now,
          },
          $setOnInsert: {
            niche: cleanNiche,
            url: item.url,
          },
        },
        upsert: true,
      },
    }))
  );

  const urls = snippets.map((s) => s.url);
  return TavilyResult.find({ niche: cleanNiche, url: { $in: urls } })
    .sort({ createdAt: -1 })
    .lean();
}

export function getSearchEngineCapabilities() {
  const tavilyKey = process.env.TAVILY_API_KEY?.trim();
  const tavilyAvailable = Boolean(tavilyKey && tavilyKey !== 'your_tavily_api_key_here');

  const configured = (process.env.SEARCH_ENGINE || 'free').trim().toLowerCase();
  const defaultSearchEngine = VALID_SEARCH_ENGINES.has(configured) ? configured : 'free';

  return {
    defaultSearchEngine,
    free: {
      available: true,
      label: 'Free Web Radar (6 Platforms · 0 credits)',
    },
    vc: {
      available: true,
      label: 'VC & Angel Radar (YC · Launch HN · TC · Crunchbase · 0 cr)',
    },
    tavily: {
      available: tavilyAvailable,
      label: 'Tavily Web + G2/Capterra',
    },
    hybrid: {
      available: tavilyAvailable,
      label: 'Hybrid Deep (Free + VC + Tavily)',
    },
  };
}

/**
 * Run multi-platform pain-point search using Free Web Radar, VC & Angel Radar, Tavily API, or Hybrid Deep mode.
 * @param {string} niche
 * @param {{ searchEngine?: string, researchDepth?: 'deep' | 'standard', signal?: AbortSignal, onQueryComplete?: Function }} [options]
 */
export async function searchPainPointsWithEngine(niche, options = {}) {
  const requested = (options.searchEngine || process.env.SEARCH_ENGINE || 'free').trim().toLowerCase();
  const engine = VALID_SEARCH_ENGINES.has(requested) ? requested : 'free';
  const deep = (options.researchDepth || 'deep') !== 'standard';

  if (engine === 'vc') {
    return searchVcAndAngelSignals(niche, options);
  }

  if (engine === 'tavily') {
    const res = await searchWithTavily(niche, options);
    return { ...res, snippets: res.snippets.map(toSnippet), sourceEngine: 'tavily' };
  }

  if (engine === 'hybrid') {
    const caps = getSearchEngineCapabilities();
    if (!caps.tavily.available) {
      return searchPainPointsFree(niche, options);
    }

    const [freeOutcome, tavilyOutcome, vcOutcome] = await Promise.allSettled([
      searchPainPointsFree(niche, options),
      searchWithTavily(niche, { ...options, onQueryComplete: undefined }),
      searchVcAndAngelSignals(niche, { ...options, includeTavily: false, onQueryComplete: undefined }),
    ]);

    const freeSnippets = freeOutcome.status === 'fulfilled' ? freeOutcome.value.snippets : [];
    const tavilySnippets = tavilyOutcome.status === 'fulfilled' ? tavilyOutcome.value.snippets : [];
    const vcSnippets = vcOutcome.status === 'fulfilled' ? vcOutcome.value.snippets : [];
    const creditsUsed = tavilyOutcome.status === 'fulfilled' ? tavilyOutcome.value.creditsUsed : 0;

    if (freeSnippets.length === 0 && tavilySnippets.length === 0 && vcSnippets.length === 0) {
      throw new Error(
        freeOutcome.reason?.message || tavilyOutcome.reason?.message || 'Hybrid deep search returned no results.'
      );
    }

    const merged = [];
    const seenUrls = new Set();
    for (const s of [...tavilySnippets, ...freeSnippets, ...vcSnippets]) {
      if (!s?.url || seenUrls.has(s.url)) continue;
      seenUrls.add(s.url);
      merged.push({
        ...s,
        platform: s.platform || inferPlatformFromUrl(s.url, s.query),
        painScore: s.painScore ?? 6,
      });
    }

    const { selected, platformsSearched, platformCounts } = selectBalancedSnippets(merged, deep ? 32 : 16);

    const sourceStatus = [
      ...(freeOutcome.status === 'fulfilled'
        ? freeOutcome.value.sourceStatus || []
        : [{ source: 'Free Web Radar', ok: false, count: 0, error: freeOutcome.reason?.message || 'failed' }]),
      ...(vcOutcome.status === 'fulfilled'
        ? vcOutcome.value.sourceStatus || []
        : [{ source: 'VC & Angel Radar', ok: false, count: 0, error: vcOutcome.reason?.message || 'failed' }]),
      ...(tavilyOutcome.status === 'fulfilled'
        ? tavilyOutcome.value.sourceStatus || []
        : [{ source: 'Tavily Web Search', ok: false, count: 0, error: tavilyOutcome.reason?.message || 'failed' }]),
    ];

    return {
      snippets: selected.map(toSnippet),
      sourceStatus,
      creditsUsed,
      queriesExecuted:
        (freeOutcome.status === 'fulfilled' ? freeOutcome.value.queriesExecuted : 0) +
        (vcOutcome.status === 'fulfilled' ? vcOutcome.value.queriesExecuted : 0) +
        (tavilyOutcome.status === 'fulfilled' ? tavilyOutcome.value.queriesExecuted : 0),
      sourceEngine: 'hybrid',
      researchDepth: deep ? 'deep' : 'standard',
      platformsSearched,
      platformCounts,
    };
  }

  return searchPainPointsFree(niche, options);
}
