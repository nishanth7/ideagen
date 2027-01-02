import {
  distillOneLinerIdeasWithGemini,
  embedTextsWithGemini,
  extractMicroSaaSIdeas,
  isGeminiConfigured,
  matchEvidenceWithGemini,
  planEvidenceSearchWithGemini,
  researchCompetitorsWithGemini,
  suggestNicheWithGemini,
  verifyIdeasWithGemini,
} from './geminiService.js';
import {
  distillOneLinerIdeasWithAntigravityCli,
  extractIdeasWithAntigravityCli,
  matchEvidenceWithAntigravityCli,
  planEvidenceSearchWithAntigravityCli,
  researchCompetitorsWithAntigravityCli,
  resolveAgyBinary,
  suggestNicheWithAntigravityCli,
  verifyIdeasWithAntigravityCli,
} from './antigravityCliService.js';

export const VALID_PROVIDERS = new Set(['auto', 'gemini', 'antigravity-cli']);

export function getProviderCapabilities() {
  const agyPath = resolveAgyBinary();

  const configuredDefault = (process.env.AI_PROVIDER || 'auto').trim().toLowerCase();
  const defaultProvider = VALID_PROVIDERS.has(configuredDefault) ? configuredDefault : 'auto';

  return {
    defaultProvider,
    gemini: {
      available: isGeminiConfigured(),
      model: process.env.GEMINI_MODEL || 'gemini-3.8-flash',
    },
    antigravityCli: {
      available: Boolean(agyPath),
      binaryPath: agyPath,
      model: process.env.AGY_MODEL || 'auto',
    },
  };
}

function resolveRequestedProvider(provider) {
  const requested = String(provider || process.env.AI_PROVIDER || 'auto')
    .trim()
    .toLowerCase();
  return VALID_PROVIDERS.has(requested) ? requested : 'auto';
}

/**
 * Run a task on the requested provider. In 'auto' mode prefer the Gemini API and
 * fall back to Antigravity CLI (`agy`) when Gemini is missing or fails.
 */
async function runWithProviderFallback(options, geminiFn, agyFn) {
  const { signal, onFallback } = options;
  const provider = resolveRequestedProvider(options.provider);

  if (provider === 'gemini') {
    return { ...(await geminiFn(options)), fallbackUsed: false };
  }

  if (provider === 'antigravity-cli') {
    return { ...(await agyFn(options)), fallbackUsed: false };
  }

  const caps = getProviderCapabilities();
  if (!caps.gemini.available && caps.antigravityCli.available) {
    return { ...(await agyFn(options)), fallbackUsed: false };
  }

  try {
    return { ...(await geminiFn(options)), fallbackUsed: false };
  } catch (err) {
    if (err?.name === 'AbortError' || signal?.aborted) throw err;
    if (!caps.antigravityCli.available) throw err;
    if (typeof onFallback === 'function') {
      onFallback(err?.message || 'Gemini API failed');
    }
    const res = await agyFn(options);
    return { ...res, fallbackUsed: true, fallbackReason: err?.message || 'Gemini API error' };
  }
}

/**
 * Extract Micro-SaaS ideas using the requested provider ('auto', 'gemini', or 'antigravity-cli').
 */
export async function extractIdeasWithProvider(niche, snippets, options = {}) {
  return runWithProviderFallback(
    options,
    (o) => extractMicroSaaSIdeas(niche, snippets, o),
    (o) => extractIdeasWithAntigravityCli(niche, snippets, o)
  );
}

/**
 * Dynamically pick a fresh high-potential niche using the configured AI provider.
 */
export async function suggestDynamicNicheWithProvider(options = {}) {
  return runWithProviderFallback(options, suggestNicheWithGemini, suggestNicheWithAntigravityCli);
}

/**
 * Distill vault ideas into crisp single-line ideas using the configured AI provider.
 */
export async function distillOneLinerIdeasWithProvider(options = {}) {
  return runWithProviderFallback(options, distillOneLinerIdeasWithGemini, distillOneLinerIdeasWithAntigravityCli);
}

/**
 * Research similar products, pricing, revenue estimates, and our competitive edge for an Idea.
 */
export async function researchCompetitorsWithProvider(options = {}) {
  return runWithProviderFallback(options, researchCompetitorsWithGemini, researchCompetitorsWithAntigravityCli);
}

/**
 * Second-pass evidence judge for freshly extracted ideas.
 */
export async function verifyIdeasWithProvider(options = {}) {
  return runWithProviderFallback(options, verifyIdeasWithGemini, verifyIdeasWithAntigravityCli);
}

/** Plan the search for more posts about one idea's problem. */
export async function planEvidenceSearchWithProvider(options = {}) {
  return runWithProviderFallback(options, planEvidenceSearchWithGemini, planEvidenceSearchWithAntigravityCli);
}

/** Check which found posts show the same problem as the idea. */
export async function matchEvidenceWithProvider(options = {}) {
  return runWithProviderFallback(options, matchEvidenceWithGemini, matchEvidenceWithAntigravityCli);
}

/**
 * Embeddings are Gemini-only; callers fall back to lexical dedupe when unavailable.
 */
export function embeddingsAvailable() {
  return isGeminiConfigured() && process.env.DISABLE_EMBEDDINGS !== 'true';
}

export async function embedTexts(texts, options = {}) {
  return embedTextsWithGemini(texts, options);
}
