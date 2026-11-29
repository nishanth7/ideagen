import { TavilyResult } from '../models/TavilyResult.js';
import { searchPainPoints as searchWithTavily } from './tavilyService.js';
import { searchPainPointsFree } from './freeSearchService.js';

export const VALID_SEARCH_ENGINES = new Set(['free', 'tavily']);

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
  const tavilyAvailable = Boolean(
    tavilyKey && tavilyKey !== 'your_tavily_api_key_here'
  );

  const configured = (process.env.SEARCH_ENGINE || 'free').trim().toLowerCase();
  const defaultSearchEngine = VALID_SEARCH_ENGINES.has(configured)
    ? configured
    : 'free';

  return {
    defaultSearchEngine,
    free: {
      available: true,
      label: 'Free Web Radar (0 credits)',
    },
    tavily: {
      available: tavilyAvailable,
      label: 'Tavily Search API',
    },
  };
}

/**
 * Run pain-point search using either Free Web Radar (0 credits) or Tavily Search API.
 * @param {string} niche
 * @param {{ searchEngine?: string, signal?: AbortSignal, onQueryComplete?: Function }} [options]
 */
export async function searchPainPointsWithEngine(niche, options = {}) {
  const requested = (options.searchEngine || process.env.SEARCH_ENGINE || 'free')
    .trim()
    .toLowerCase();
  const engine = VALID_SEARCH_ENGINES.has(requested) ? requested : 'free';

  if (engine === 'tavily') {
    const res = await searchWithTavily(niche, options);
    return { ...res, sourceEngine: 'tavily' };
  }

  return searchPainPointsFree(niche, options);
}
