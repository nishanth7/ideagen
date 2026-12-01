import {
  distillOneLinerIdeasWithGemini,
  extractMicroSaaSIdeas,
  researchCompetitorsWithGemini,
  suggestNicheWithGemini,
} from './geminiService.js';
import {
  distillOneLinerIdeasWithAntigravityCli,
  extractIdeasWithAntigravityCli,
  researchCompetitorsWithAntigravityCli,
  resolveAgyBinary,
  suggestNicheWithAntigravityCli,
} from './antigravityCliService.js';

export const VALID_PROVIDERS = new Set(['auto', 'gemini', 'antigravity-cli']);

export function getProviderCapabilities() {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const geminiAvailable = Boolean(
    geminiKey && geminiKey !== 'your_gemini_api_key_here'
  );
  const agyPath = resolveAgyBinary();

  const configuredDefault = (process.env.AI_PROVIDER || 'auto').trim().toLowerCase();
  const defaultProvider = VALID_PROVIDERS.has(configuredDefault)
    ? configuredDefault
    : 'auto';

  return {
    defaultProvider,
    gemini: {
      available: geminiAvailable,
      model: process.env.GEMINI_MODEL || 'gemini-3.8-flash',
    },
    antigravityCli: {
      available: Boolean(agyPath),
      binaryPath: agyPath,
      model: process.env.AGY_MODEL || 'auto',
    },
  };
}

/**
 * Extract Micro-SaaS ideas using the requested provider ('auto', 'gemini', or 'antigravity-cli').
 * @param {string} niche
 * @param {Array<{ title: string, url: string, content: string }>} snippets
 * @param {{ provider?: string, signal?: AbortSignal, onFallback?: (reason: string) => void }} [options]
 */
export async function extractIdeasWithProvider(niche, snippets, options = {}) {
  const { signal, onFallback, existingIdeas = [], industry = '' } = options;
  const requested = (options.provider || process.env.AI_PROVIDER || 'auto')
    .trim()
    .toLowerCase();
  const provider = VALID_PROVIDERS.has(requested) ? requested : 'auto';

  if (provider === 'gemini') {
    const result = await extractMicroSaaSIdeas(niche, snippets, {
      signal,
      existingIdeas,
      industry,
    });
    return { ...result, fallbackUsed: false };
  }

  if (provider === 'antigravity-cli') {
    const result = await extractIdeasWithAntigravityCli(niche, snippets, {
      signal,
      existingIdeas,
      industry,
    });
    return { ...result, fallbackUsed: false };
  }

  // 'auto': prefer Gemini API if configured, automatically fall back to Antigravity CLI (`agy`)
  const caps = getProviderCapabilities();

  if (!caps.gemini.available && caps.antigravityCli.available) {
    const result = await extractIdeasWithAntigravityCli(niche, snippets, {
      signal,
      existingIdeas,
      industry,
    });
    return { ...result, fallbackUsed: false };
  }

  try {
    const result = await extractMicroSaaSIdeas(niche, snippets, {
      signal,
      existingIdeas,
      industry,
    });
    return { ...result, fallbackUsed: false };
  } catch (geminiErr) {
    if (geminiErr?.name === 'AbortError' || signal?.aborted) {
      throw geminiErr;
    }

    if (!caps.antigravityCli.available) {
      throw geminiErr;
    }

    if (typeof onFallback === 'function') {
      onFallback(geminiErr?.message || 'Gemini API failed');
    }

    const result = await extractIdeasWithAntigravityCli(niche, snippets, {
      signal,
      existingIdeas,
      industry,
    });
    return {
      ...result,
      fallbackUsed: true,
      fallbackReason: geminiErr?.message || 'Gemini API error',
    };
  }
}

/**
 * Dynamically pick a fresh high-potential niche using the configured AI provider.
 */
export async function suggestDynamicNicheWithProvider(options = {}) {
  const { signal } = options;
  const requested = (options.provider || process.env.AI_PROVIDER || 'auto')
    .trim()
    .toLowerCase();
  const provider = VALID_PROVIDERS.has(requested) ? requested : 'auto';

  if (provider === 'gemini') {
    return suggestNicheWithGemini(options);
  }

  if (provider === 'antigravity-cli') {
    return suggestNicheWithAntigravityCli(options);
  }

  const caps = getProviderCapabilities();
  if (!caps.gemini.available && caps.antigravityCli.available) {
    return suggestNicheWithAntigravityCli(options);
  }

  try {
    return await suggestNicheWithGemini(options);
  } catch (err) {
    if (err?.name === 'AbortError' || signal?.aborted) throw err;
    if (!caps.antigravityCli.available) throw err;
    return suggestNicheWithAntigravityCli(options);
  }
}

async function runWithProviderFallback(options, geminiFn, agyFn) {
  const { signal } = options;
  const requested = (options.provider || process.env.AI_PROVIDER || 'auto')
    .trim()
    .toLowerCase();
  const provider = VALID_PROVIDERS.has(requested) ? requested : 'auto';

  if (provider === 'gemini') {
    const res = await geminiFn(options);
    return { ...res, fallbackUsed: false };
  }

  if (provider === 'antigravity-cli') {
    const res = await agyFn(options);
    return { ...res, fallbackUsed: false };
  }

  const caps = getProviderCapabilities();
  if (!caps.gemini.available && caps.antigravityCli.available) {
    const res = await agyFn(options);
    return { ...res, fallbackUsed: false };
  }

  try {
    const res = await geminiFn(options);
    return { ...res, fallbackUsed: false };
  } catch (err) {
    if (err?.name === 'AbortError' || signal?.aborted) throw err;
    if (!caps.antigravityCli.available) throw err;
    const res = await agyFn(options);
    return { ...res, fallbackUsed: true };
  }
}

/**
 * Distill all generated vault ideas into crisp single-line ideas using the configured AI provider.
 */
export async function distillOneLinerIdeasWithProvider(options = {}) {
  return runWithProviderFallback(
    options,
    distillOneLinerIdeasWithGemini,
    distillOneLinerIdeasWithAntigravityCli
  );
}

/**
 * Research similar products, pricing, revenue estimates, and our competitive edge for a specific Idea.
 */
export async function researchCompetitorsWithProvider(options = {}) {
  return runWithProviderFallback(
    options,
    researchCompetitorsWithGemini,
    researchCompetitorsWithAntigravityCli
  );
}
