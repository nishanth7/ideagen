/** Finds and checks more pain posts for one starred idea. Read-only on every platform. */
import {
  matchEvidenceWithProvider,
  planEvidenceSearchWithProvider,
  verifyIdeasWithProvider,
} from './aiProviderService.js';
import { mergeEvidence, selectCandidates } from './evidenceMatchService.js';
import { searchDiscussions } from './freeSearchService.js';
import { combineUsage, rescoreReach } from './ideaPipelineService.js';
import { narrowerReach } from './marketReachService.js';

/** Idea fields this search may change. */
const UPDATED_FIELDS = [
  'sourceUrls',
  'evidenceQuotes',
  'sourcePlatforms',
  'latestEvidenceAt',
  'paymentEvidence',
  'buyerType',
  'audienceReach',
  'validationScorecard',
  'verification',
];

const defaultSteps = {
  plan: planEvidenceSearchWithProvider,
  search: searchDiscussions,
  match: matchEvidenceWithProvider,
  judge: verifyIdeasWithProvider,
};

/** What the founder should know about sources that did not (fully) answer. */
function sourceWarnings(sourceStatus) {
  return sourceStatus
    .filter(({ ok, failed = 0 }) => !ok || failed > 0)
    .map(({ source, ok, failed = 0, total = 0 }) =>
      ok ? `${source} answered only ${total - failed} of ${total} searches` : `${source} was unavailable`
    );
}

/**
 * @param {object} idea plain idea object
 * @param {object} [options]
 * @param {(message: string) => void} [options.onProgress]
 * @returns {Promise<{ updates: object, checked: number, added: number, warnings: string[], usage: object|null }>}
 */
export async function findMoreEvidence(idea, options = {}) {
  const { signal, onProgress = () => {}, steps = {}, now = new Date() } = options;
  const { plan, search, match, judge } = { ...defaultSteps, ...steps };
  let provider = options.provider || 'auto';
  let usage = null;
  // Once Gemini failed over to the CLI, stay there: retrying Gemini first only costs time.
  const track = (result) => {
    usage = combineUsage(usage, result.usage);
    if (result.fallbackUsed) provider = 'antigravity-cli';
    return result;
  };

  onProgress('Choosing search phrases…');
  const planned = track(await plan({ idea, provider, signal }));
  if (planned.queries.length === 0) {
    const error = new Error('The AI returned no usable search phrases. Try again.');
    error.statusCode = 502;
    throw error;
  }

  onProgress(`Searching for “${planned.queries.join('”, “')}”…`);
  const found = await search(planned.queries, { subreddits: planned.subreddits, signal });
  const warnings = sourceWarnings(found.sourceStatus);

  const candidates = selectCandidates(found.posts, idea, planned.queries);
  let confirmed = [];
  if (candidates.length > 0) {
    onProgress(`Checking ${candidates.length} posts…`);
    confirmed = track(await match({ idea, candidates, provider, signal })).matches;
  }

  const merged = mergeEvidence(idea, confirmed, { buyerType: planned.buyerType });
  let next = merged.idea;

  // Judge the idea again on everything collected. Without quotes there is nothing to judge.
  const needsJudge = merged.added > 0 || idea.verification?.status !== 'supported';
  if (needsJudge && next.evidenceQuotes.length > 0) {
    try {
      onProgress('Checking the idea against all its posts…');
      const { verdicts } = track(await judge({ ideas: [next], sourceSnippets: candidates, provider, signal }));
      const verdict = verdicts?.[0];
      if (verdict) next = applyVerdict(next, verdict);
      else warnings.push('The evidence check gave no verdict');
    } catch (err) {
      if (err?.name === 'AbortError' || signal?.aborted) throw err;
      warnings.push('The evidence check failed, so the new posts are saved without a verdict');
    }
  }

  const updates = Object.fromEntries(UPDATED_FIELDS.map((key) => [key, next[key]]));
  updates.evidenceSearch = { at: now, checked: candidates.length, added: merged.added };
  return { updates, checked: candidates.length, added: merged.added, warnings, usage };
}

function applyVerdict(idea, verdict) {
  const audienceReach = narrowerReach(idea.audienceReach, verdict.audienceReach) || idea.audienceReach;
  return {
    ...rescoreReach({ ...idea, audienceReach }),
    verification: {
      status: verdict.supported ? 'supported' : 'unsupported',
      confidence: verdict.confidence,
      reason: verdict.reason,
      sellable: verdict.sellable ?? null,
      sellableReason: verdict.sellableReason || '',
    },
  };
}
