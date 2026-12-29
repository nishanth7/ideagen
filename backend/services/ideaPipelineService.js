import { Idea } from '../models/Idea.js';
import { RejectedIdea } from '../models/RejectedIdea.js';
import {
  embedTexts,
  embeddingsAvailable,
  researchCompetitorsWithProvider,
  verifyIdeasWithProvider,
} from './aiProviderService.js';
import { gatherLiveCompetitorSignals, verifyCompetitorProducts } from './competitorResearchService.js';
import { scorePainSignal } from './freeSearchService.js';
import {
  currentEmbeddings,
  EMBEDDING_TEXT_VERSION,
  filterDuplicateIdeas,
  filterSoloQualityIdeas,
  getSemanticDuplicateThreshold,
  ideaEmbeddingText,
  selectSemanticallyUnique,
} from './ideaDedupeService.js';
import { blendTotalScore, canonicalUrl } from './ideaNormalizer.js';
import { computeReachScore, filterBroadPaidIdeas, narrowerReach } from './marketReachService.js';
import { computePersonalFit, loadRejectedForDedupe } from './preferenceService.js';
import { filterSellableIdeas, productKeyFromUrl } from './sellabilityService.js';

const LEXICAL_POOL_SIZE = 300;
const SEMANTIC_POOL_LIMIT = 5000;
const BACKFILL_BATCH = 100;

export function combineUsage(...usages) {
  const list = usages.filter(Boolean);
  if (list.length === 0) return null;
  return list.reduce((acc, u) => ({
    ...acc,
    promptTokens: (acc.promptTokens || 0) + (u.promptTokens || 0),
    outputTokens: (acc.outputTokens || 0) + (u.outputTokens || 0),
    thoughtsTokens: (acc.thoughtsTokens || 0) + (u.thoughtsTokens || 0),
    totalTokens: (acc.totalTokens || 0) + (u.totalTokens || 0),
  }));
}

/**
 * Ideas used for lexical dedupe + "don't repeat these" prompt context.
 */
export async function loadRecentIdeasForDedupe(limit = LEXICAL_POOL_SIZE) {
  return Idea.find()
    .sort({ createdAt: -1 })
    .limit(limit)
    .select('niche problemSummary proposedMicroSaaS targetCustomer sourceUrls willingnessToPayScore')
    .lean();
}

/**
 * Embed saved or deleted ideas whose vector is missing or was built from an older
 * text format, so new ideas are compared like for like.
 */
async function backfillEmbeddings(Model, signal) {
  const missing = await Model.find({
    embeddingVersion: { $ne: EMBEDDING_TEXT_VERSION },
    problemSummary: { $nin: ['', null] },
  })
    .sort({ createdAt: -1 })
    .limit(BACKFILL_BATCH)
    .select('problemSummary proposedMicroSaaS targetCustomer')
    .lean();
  if (missing.length === 0) return 0;

  const vectors = await embedTexts(missing.map(ideaEmbeddingText), { signal });
  await Model.bulkWrite(
    missing.map((idea, i) => ({
      updateOne: {
        filter: { _id: idea._id },
        update: { $set: { embedding: vectors[i], embeddingVersion: EMBEDDING_TEXT_VERSION } },
      },
    }))
  );
  return missing.length;
}

/**
 * Drop candidates that are semantically equivalent to anything in the vault.
 * Attaches `embedding` to kept candidates so it is stored on insert.
 */
async function semanticDedupe(candidates, signal) {
  if (candidates.length === 0 || !embeddingsAvailable()) {
    return { ideas: candidates, duplicates: 0, similarToRejected: 0, applied: false };
  }

  await backfillEmbeddings(Idea, signal);
  await backfillEmbeddings(RejectedIdea, signal);

  const [candidateVectors, existing, rejected] = await Promise.all([
    embedTexts(candidates.map(ideaEmbeddingText), { signal }),
    Idea.find({ embeddingVersion: EMBEDDING_TEXT_VERSION })
      .sort({ createdAt: -1 })
      .limit(SEMANTIC_POOL_LIMIT)
      .select('+embedding')
      .lean(),
    loadRejectedForDedupe({ withEmbeddings: true }),
  ]);
  const threshold = getSemanticDuplicateThreshold();

  // 1) Anything close to an idea the user deleted is dropped.
  const vsRejected = selectSemanticallyUnique(candidateVectors, currentEmbeddings(rejected), threshold);
  const afterRejected = vsRejected.keepIndexes;

  // 2) Then the usual vault-wide duplicate check.
  const vsVault = selectSemanticallyUnique(
    afterRejected.map((i) => candidateVectors[i]),
    currentEmbeddings(existing),
    threshold
  );

  return {
    ideas: vsVault.keepIndexes.map((k) => {
      const i = afterRejected[k];
      return { ...candidates[i], embedding: candidateVectors[i], embeddingVersion: EMBEDDING_TEXT_VERSION };
    }),
    duplicates: vsVault.duplicateIndexes.length,
    similarToRejected: vsRejected.duplicateIndexes.length,
    applied: true,
  };
}

/** Lower an idea's audience claim to the judge's, and rescore it. */
function withJudgedReach(idea, judgedReach) {
  const audienceReach = narrowerReach(idea.audienceReach, judgedReach);
  if (!audienceReach || audienceReach === idea.audienceReach) return idea;
  const next = { ...idea, audienceReach };
  const sc = idea.validationScorecard;
  if (sc) {
    const reachScore = computeReachScore(next);
    const totalScore =
      sc.modelScore && sc.evidenceScore ? blendTotalScore(sc.modelScore, sc.evidenceScore, reachScore) : sc.totalScore;
    next.validationScorecard = { ...sc, reachScore, totalScore };
  }
  return next;
}

/**
 * Apply the evidence judge's verdicts. Unsupported ideas, ideas nobody would pay
 * for and ideas for a small audience are dropped; if the judge itself fails, ideas are kept as "unchecked".
 */
export function applyVerificationVerdicts(ideas, verdicts) {
  const kept = [];
  let rejected = 0;
  let notSellable = 0;
  let tooNarrow = 0;
  ideas.forEach((idea, i) => {
    const v = verdicts?.[i];
    if (!v) {
      kept.push({
        ...idea,
        verification: { status: 'unchecked', confidence: null, reason: '', sellable: null, sellableReason: '' },
      });
      return;
    }
    if (!v.supported) {
      rejected += 1;
      return;
    }
    if (v.sellable === false) {
      notSellable += 1;
      return;
    }
    const judged = withJudgedReach(idea, v.audienceReach);
    if (judged.audienceReach === 'narrow') {
      tooNarrow += 1;
      return;
    }
    kept.push({
      ...judged,
      verification: {
        status: 'supported',
        confidence: v.confidence,
        reason: v.reason,
        sellable: v.sellable ?? null,
        sellableReason: v.sellableReason || '',
      },
    });
  });
  return { ideas: kept, rejected, notSellable, tooNarrow };
}

/**
 * Post-extraction pipeline shared by manual scans and Auto-Radar:
 * quality gate → lexical dedupe → semantic dedupe → evidence verification.
 * @returns {Promise<{ ideas: Array, stats: object, usage: object|null }>}
 */
export async function finalizeExtractedIdeas({
  ideas = [],
  existingIdeas = [],
  sourceSnippets = [],
  rejectedNoEvidence = 0,
  provider = 'auto',
  profile = null,
  useAi = true,
  signal,
  onStage,
}) {
  const stats = {
    rejectedNoEvidence,
    rejectedLowQuality: 0,
    rejectedNotSellable: 0,
    rejectedTooNarrow: 0,
    rejectedNoDemand: 0,
    rejectedNoChannel: 0,
    duplicates: 0,
    similarToRejected: 0,
    rejectedUnsupported: 0,
    semanticDedupe: false,
    verification: 'skipped',
    warnings: [],
  };

  // Quality gate, tightened automatically when the user keeps deleting ideas as
  // "too complex" or "weak evidence".
  const gate = {};
  if (profile?.adapt?.minSolo) {
    gate.minSoloBuildability = Math.max(Number(process.env.QUALITY_MIN_SOLO) || 5, profile.adapt.minSolo);
  }
  // Sellability first: vendor bugs, consumer gripes, single-product evidence.
  const sellable = filterSellableIdeas(ideas);
  stats.rejectedNotSellable = sellable.rejected;

  // Then market size: a large audience, with some sign that people already pay.
  const broad = filterBroadPaidIdeas(sellable.ideas);
  stats.rejectedTooNarrow = broad.tooNarrow;
  stats.rejectedNoDemand = broad.noDemandProof;
  stats.rejectedNoChannel = broad.noChannel;

  const { qualityIdeas, filteredLowQuality } = filterSoloQualityIdeas(broad.ideas, gate);
  const minEvidence = profile?.adapt?.minEvidence || 0;
  const evidenceOk = qualityIdeas.filter((i) => (i.validationScorecard?.evidenceScore ?? 10) >= minEvidence);
  stats.rejectedLowQuality = filteredLowQuality + (qualityIdeas.length - evidenceOk.length);

  // Word-overlap check against recent vault ideas AND ideas the user deleted.
  const rejectedTexts = await loadRejectedForDedupe().catch(() => []);
  const vsRejected = filterDuplicateIdeas(evidenceOk, rejectedTexts);
  stats.similarToRejected += vsRejected.skippedCount;
  const { uniqueIdeas, skippedCount } = filterDuplicateIdeas(vsRejected.uniqueIdeas, existingIdeas);
  stats.duplicates += skippedCount;

  let current = uniqueIdeas;
  if (useAi) {
    try {
      onStage?.('dedupe', 'Checking vault for semantic duplicates...');
      const semantic = await semanticDedupe(current, signal);
      current = semantic.ideas;
      stats.duplicates += semantic.duplicates;
      stats.similarToRejected += semantic.similarToRejected;
      stats.semanticDedupe = semantic.applied;
    } catch (err) {
      if (err?.name === 'AbortError' || signal?.aborted) throw err;
      stats.warnings.push(`Semantic dedupe skipped: ${err?.message || 'embedding failed'}`);
    }
  }

  let usage = null;
  if (useAi && current.length > 0 && process.env.VERIFY_IDEAS !== 'false') {
    try {
      onStage?.('verifying', `Fact-checking ${current.length} idea(s) against their cited evidence...`);
      const result = await verifyIdeasWithProvider({ ideas: current, sourceSnippets, provider, signal });
      usage = result.usage;
      const applied = applyVerificationVerdicts(current, result.verdicts);
      current = applied.ideas;
      stats.rejectedUnsupported = applied.rejected;
      stats.rejectedNotSellable += applied.notSellable;
      stats.rejectedTooNarrow += applied.tooNarrow;
      stats.verification = 'done';
    } catch (err) {
      if (err?.name === 'AbortError' || signal?.aborted) throw err;
      stats.verification = 'failed';
      stats.warnings.push(`Evidence check failed, ideas saved as unchecked: ${err?.message || 'error'}`);
    }
  }

  // Personal fit for the ideas that survived (needs enough feedback to be non-null).
  if (profile?.active) {
    current = current.map((idea) => {
      const { fit, reasons } = computePersonalFit(idea, idea.embedding, profile);
      return { ...idea, personalFit: fit, personalFitReasons: reasons };
    });
  }

  return { ideas: current, stats, usage };
}

/**
 * Cheap pre-LLM check for Auto-Radar: skips extraction (saving ~35k tokens) when
 * snippets lack >= 2 open discussions or mostly reuse URLs already saved in vault.
 */
export function hasSufficientFreshSignal(snippets = [], existingIdeas = []) {
  const openSnippets = snippets.filter((s) => s?.url && productKeyFromUrl(s.url) === null);
  if (openSnippets.length < 2) {
    return { ok: false, reason: 'Too few open workflow discussions (only app reviews/issues found)' };
  }

  const savedUrls = new Set();
  for (const idea of existingIdeas) {
    for (const u of idea?.sourceUrls || []) {
      const c = canonicalUrl(u);
      if (c) savedUrls.add(c);
    }
  }

  const freshOpen = openSnippets.filter((s) => !savedUrls.has(canonicalUrl(s.url)));
  if (freshOpen.length < 2) {
    return { ok: false, reason: 'All open discussion threads in this niche were already mined' };
  }

  const hasText = freshOpen.some((s) => String(s.title || s.content || '').trim().length > 0);
  if (hasText) {
    const MIN_PAIN_SCORE_FOR_AI = 4;
    const isVcSignal = (s) =>
      ['YC Startups', 'YC RFS', 'TechCrunch Venture', 'Crunchbase News', 'VC Thesis'].includes(s?.platform) ||
      /VC (Funded|Graveyard)/i.test(String(s?.content || ''));
    const strongFresh = freshOpen.filter(
      (s) => isVcSignal(s) || scorePainSignal(`${s.title || ''} ${s.content || ''}`) >= MIN_PAIN_SCORE_FOR_AI
    );
    if (strongFresh.length < 2) {
      return {
        ok: false,
        reason: 'Fresh threads lack enough concrete pain or workaround signal to spend AI tokens',
      };
    }
  }

  return { ok: true, reason: '' };
}

/**
 * Auto-populate verified similarProducts, ourAdvantageSummary, and revenuePotential
 * on the 1-3 surviving ideas before saving so users get real competitor proof immediately.
 */
export async function enrichIdeasWithCompetitors(
  ideas = [],
  { provider = 'auto', searchEngine = 'free', signal, maxIdeas = 3 } = {}
) {
  if (!Array.isArray(ideas) || ideas.length === 0 || process.env.AUTO_ENRICH_COMPETITORS === 'false') {
    return { ideas, usage: null, tavilyCreditsUsed: 0 };
  }

  const includeTavily = searchEngine === 'tavily' || searchEngine === 'hybrid';
  const targets = ideas.slice(0, maxIdeas);
  let totalCredits = 0;
  const usages = [];

  const settled = await Promise.allSettled(
    targets.map(async (idea) => {
      const { snippets, tavilyCreditsUsed } = await gatherLiveCompetitorSignals(idea, {
        includeTavily,
        signal,
      });
      totalCredits += tavilyCreditsUsed || 0;

      const aiRes = await researchCompetitorsWithProvider({
        idea,
        competitorSnippets: snippets,
        provider,
        signal,
      });
      if (aiRes?.usage) usages.push(aiRes.usage);

      const evidenceAsSignals = (idea.evidenceQuotes || []).map((q) => ({
        source: 'Idea evidence',
        name: '',
        url: q.url,
        summary: q.quote,
      }));
      const { products: verifiedProducts } = await verifyCompetitorProducts(
        aiRes.similarProducts,
        [...snippets, ...evidenceAsSignals],
        { signal }
      );

      return {
        ...idea,
        similarProducts: verifiedProducts,
        ourAdvantageSummary: aiRes.ourAdvantageSummary || idea.ourAdvantageSummary,
        revenuePotential: aiRes.revenuePotential || idea.revenuePotential,
        incumbentTools:
          verifiedProducts.length > 0 && (!idea.incumbentTools || idea.incumbentTools.length === 0)
            ? verifiedProducts.map((p) => p.name).slice(0, 4)
            : idea.incumbentTools,
        competitorsResearchedAt: new Date(),
      };
    })
  );

  if (signal?.aborted) {
    const aborted = settled.find((r) => r.status === 'rejected' && r.reason?.name === 'AbortError');
    if (aborted) throw aborted.reason;
  }

  const enriched = ideas.map((orig, idx) => {
    if (idx >= targets.length) return orig;
    const outcome = settled[idx];
    return outcome?.status === 'fulfilled' ? outcome.value : orig;
  });

  return {
    ideas: enriched,
    usage: combineUsage(...usages),
    tavilyCreditsUsed: totalCredits,
  };
}

export function describeFilterStats(stats) {
  const parts = [];
  if (stats.rejectedNoEvidence) parts.push(`${stats.rejectedNoEvidence} without valid citations`);
  if (stats.rejectedNotSellable) parts.push(`${stats.rejectedNotSellable} nobody would pay for`);
  if (stats.rejectedTooNarrow) parts.push(`${stats.rejectedTooNarrow} for too small an audience`);
  if (stats.rejectedNoDemand) parts.push(`${stats.rejectedNoDemand} with no sign anyone pays`);
  if (stats.rejectedNoChannel)
    parts.push(`${stats.rejectedNoChannel} cheap consumer app with no free way to reach buyers`);
  if (stats.rejectedLowQuality) parts.push(`${stats.rejectedLowQuality} low-score`);
  if (stats.duplicates) parts.push(`${stats.duplicates} duplicate`);
  if (stats.similarToRejected) parts.push(`${stats.similarToRejected} similar to ideas you deleted`);
  if (stats.rejectedUnsupported) parts.push(`${stats.rejectedUnsupported} not supported by evidence`);
  return parts.join(', ');
}
