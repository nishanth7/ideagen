import { FeedbackEvent, FEEDBACK_EVENT_TYPES, DELETE_REASONS } from '../models/FeedbackEvent.js';
import { Idea } from '../models/Idea.js';
import { RejectedIdea } from '../models/RejectedIdea.js';
import { embedTexts, embeddingsAvailable } from './aiProviderService.js';
import { cosineSimilarity, EMBEDDING_TEXT_VERSION, ideaEmbeddingText } from './ideaDedupeService.js';

// ---------------------------------------------------------------------------
// Tunables
// ---------------------------------------------------------------------------
const MIN_LABELS_TO_PERSONALIZE = 3; // stars + explicit deletes before fit scores appear
const EVENT_HALF_LIFE_DAYS = 90;
const EVENT_LOOKBACK_DAYS = 365;
const DAY_MS = 86_400_000;

export const SCORE_DIMENSIONS = [
  'painFrequency',
  'workaroundProof',
  'competitorWeakness',
  'willingnessToPayScore',
  'soloBuildability',
  'evidenceScore',
];

const DIMENSION_LABELS = {
  painFrequency: 'frequent pain',
  workaroundProof: 'proof of workarounds',
  competitorWeakness: 'weak competitors',
  willingnessToPayScore: 'willingness to pay',
  soloBuildability: 'easy solo builds',
  evidenceScore: 'strong evidence',
};

// Market affinity added per event type (market = industry, else niche)
const EVENT_MARKET_WEIGHTS = {
  scan: 1,
  competitor_research: 1,
  details_open: 0.5,
  source_click: 0.5,
  oneliner_star: 2,
  oneliner_unstar: -0.5,
  oneliner_delete: -1.5,
  unstar: -1,
};

// How strongly a deletion counts against the idea's market, by reason
const DELETE_MARKET_PENALTY = {
  not_my_market: -5,
  too_small: -2,
  already_solved: -1,
  too_complex: -1,
  weak_evidence: -0.5,
  duplicate: 0,
  none: -2,
};

export const DELETE_REASON_LABELS = {
  too_complex: 'Too complex to build',
  not_my_market: 'Not my market',
  already_solved: 'Already solved',
  weak_evidence: 'Weak evidence',
  too_small: 'Market too small',
  duplicate: 'Duplicate',
};

const REASON_RULES = {
  too_complex:
    'Keep MVPs very simple: a small web app one person can build in 2–4 weeks, with no heavy integrations, hardware, or compliance work.',
  already_solved:
    'Avoid crowded categories with strong incumbents; only propose ideas where users say existing tools fail them.',
  weak_evidence:
    'Only propose ideas backed by several clear first-person complaints; skip ideas resting on a single vague post.',
  too_small: 'Prefer problems where buyers already spend money or lose many hours each week; skip tiny hobby markets.',
  duplicate: "Make every idea clearly different from the user's existing ideas.",
};

// ---------------------------------------------------------------------------
// Pure helpers (unit tested)
// ---------------------------------------------------------------------------

export function marketKey(text) {
  return String(text || '')
    .trim()
    .toLowerCase();
}

function marketOf(item) {
  const industry = String(item?.industry || '').trim();
  if (industry && industry !== 'Custom Watchlist') return industry;
  return String(item?.niche || '').trim();
}

function decay(date, now) {
  const t = date ? new Date(date).getTime() : now;
  const ageDays = Math.max(0, (now - t) / DAY_MS);
  return 0.5 ** (ageDays / EVENT_HALF_LIFE_DAYS);
}

function scoresOf(item) {
  const sc = item?.validationScorecard || item?.scores || {};
  return {
    painFrequency: sc.painFrequency,
    workaroundProof: sc.workaroundProof,
    competitorWeakness: sc.competitorWeakness,
    willingnessToPayScore: item?.willingnessToPayScore ?? sc.willingnessToPayScore,
    soloBuildability: sc.soloBuildability,
    evidenceScore: sc.evidenceScore,
    totalScore: sc.totalScore,
  };
}

export function ideaSnapshot(idea) {
  return {
    niche: idea?.niche || '',
    industry: idea?.industry || '',
    problemSummary: idea?.problemSummary || '',
    proposedMicroSaaS: idea?.proposedMicroSaaS || '',
    targetCustomer: idea?.targetCustomer || '',
    sourcePlatforms: idea?.sourcePlatforms || [],
    scores: scoresOf(idea),
  };
}

function normalizeVector(v) {
  const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
  return n === 0 ? v : v.map((x) => x / n);
}

export function centroid(vectors = []) {
  const valid = vectors.filter((v) => Array.isArray(v) && v.length > 0);
  if (valid.length === 0) return null;
  const dim = valid[0].length;
  const sum = new Array(dim).fill(0);
  let count = 0;
  for (const v of valid) {
    if (v.length !== dim) continue;
    const nv = normalizeVector(v);
    for (let i = 0; i < dim; i++) sum[i] += nv[i];
    count += 1;
  }
  return count === 0 ? null : normalizeVector(sum.map((x) => x / count));
}

function average(nums) {
  const valid = nums.filter((n) => Number.isFinite(n));
  return valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : null;
}

function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}

/**
 * Build the user's preference profile from raw data. Pure: no DB access.
 * @param {{ starred: Array, rejected: Array, events: Array, now?: number }} data
 *   starred  — currently starred ideas (optionally with `embedding`)
 *   rejected — explicitly deleted ideas (weight > 0, optionally with `embedding`, `reason`)
 *   events   — FeedbackEvent documents
 */
export function buildProfileFromData({ starred = [], rejected = [], events = [], now = Date.now() }) {
  const affinity = new Map(); // key -> { label, score }
  const bump = (label, delta) => {
    const key = marketKey(label);
    if (!key || !delta) return;
    const entry = affinity.get(key) || { label: String(label).trim(), score: 0 };
    entry.score += delta;
    affinity.set(key, entry);
  };

  for (const idea of starred) {
    bump(marketOf(idea), 3);
  }

  const reasonCounts = Object.fromEntries(DELETE_REASONS.map((r) => [r, 0]));
  for (const r of rejected) {
    if (r.reason && r.reason in reasonCounts) reasonCounts[r.reason] += 1;
    const penalty = DELETE_MARKET_PENALTY[r.reason || 'none'] ?? DELETE_MARKET_PENALTY.none;
    bump(marketOf(r), penalty * decay(r.createdAt, now));
  }

  const searchCounts = new Map();
  for (const e of events) {
    const weight = EVENT_MARKET_WEIGHTS[e.type];
    if (!weight) continue;
    const market = e.type === 'scan' ? e.niche : marketOf(e.idea || e);
    bump(market, weight * decay(e.createdAt, now));
    if (e.type === 'scan' && e.niche) {
      const k = marketKey(e.niche);
      searchCounts.set(k, { label: e.niche, count: (searchCounts.get(k)?.count || 0) + 1 });
    }
  }

  const markets = [...affinity.values()]
    .map((m) => ({ ...m, score: Number(m.score.toFixed(2)) }))
    .sort((a, b) => b.score - a.score);
  const likedMarkets = markets.filter((m) => m.score >= 2).slice(0, 8);
  const dislikedMarkets = markets
    .filter((m) => m.score <= -2)
    .sort((a, b) => a.score - b.score)
    .slice(0, 8);

  // Which score dimensions separate liked from disliked ideas
  const dimensionPreferences = {};
  for (const dim of SCORE_DIMENSIONS) {
    const liked = average(starred.map((i) => scoresOf(i)[dim]));
    const disliked = average(rejected.map((i) => scoresOf(i)[dim]));
    dimensionPreferences[dim] =
      liked !== null && disliked !== null && starred.length >= 2 && rejected.length >= 2
        ? Number((liked - disliked).toFixed(2))
        : 0;
  }

  const positives = starred.length;
  const negatives = rejected.length;

  const rules = [];
  for (const [reason, count] of Object.entries(reasonCounts)) {
    if (count >= 2 && REASON_RULES[reason]) rules.push(REASON_RULES[reason]);
  }
  if (dislikedMarkets.length > 0) {
    rules.push(`Avoid markets the user keeps rejecting: ${dislikedMarkets.map((m) => m.label).join(', ')}.`);
  }
  for (const [dim, delta] of Object.entries(dimensionPreferences)) {
    if (delta >= 1.5) rules.push(`The user favours ideas with ${DIMENSION_LABELS[dim]}.`);
  }

  const adapt = {
    minSolo: reasonCounts.too_complex >= 5 ? 7 : reasonCounts.too_complex >= 2 ? 6 : null,
    minEvidence: reasonCounts.weak_evidence >= 5 ? 5 : reasonCounts.weak_evidence >= 2 ? 4 : null,
  };

  const exampleOf = (i) => ({
    niche: i.niche || '',
    industry: i.industry || '',
    problemSummary: i.problemSummary || '',
    proposedMicroSaaS: i.proposedMicroSaaS || '',
    reason: i.reason || null,
  });

  return {
    active: positives + negatives >= MIN_LABELS_TO_PERSONALIZE,
    labels: { positives, negatives, minNeeded: MIN_LABELS_TO_PERSONALIZE },
    eventsCount: events.length,
    markets,
    likedMarkets,
    dislikedMarkets,
    recentSearches: [...searchCounts.values()].sort((a, b) => b.count - a.count).slice(0, 10),
    reasonCounts,
    dimensionPreferences,
    rules,
    adapt,
    examples: {
      liked: starred.slice(0, 5).map(exampleOf),
      disliked: rejected.slice(0, 5).map(exampleOf),
    },
    centroids: {
      positive: centroid(starred.map((i) => i.embedding)),
      negative: centroid(rejected.map((i) => i.embedding)),
    },
    semanticStats: null,
    builtAt: new Date(now).toISOString(),
  };
}

function zScore(value, stats) {
  if (!Number.isFinite(value) || !stats) return 0;
  return stats.std > 1e-6 ? (value - stats.mean) / stats.std : 0;
}

/**
 * 0-100 "fit with what this user likes", plus human-readable reasons.
 * Returns fit = null until the user has given enough feedback.
 */
export function computePersonalFit(idea, embedding, profile) {
  if (!profile?.active) return { fit: null, reasons: [] };

  let score = 50;
  const reasons = [];
  const stats = profile.semanticStats || {
    positive: { mean: 0.6, std: 0.08 },
    negative: { mean: 0.6, std: 0.08 },
  };

  if (Array.isArray(embedding) && embedding.length > 0) {
    if (profile.centroids?.positive) {
      const z = zScore(cosineSimilarity(embedding, profile.centroids.positive), stats.positive);
      score += clamp(12 * z, -20, 20);
      if (z >= 0.8) reasons.push('Similar to ideas you starred');
    }
    if (profile.centroids?.negative) {
      const z = zScore(cosineSimilarity(embedding, profile.centroids.negative), stats.negative);
      score -= clamp(12 * z, -20, 20);
      if (z >= 0.8) reasons.push('Similar to ideas you deleted');
    }
  }

  const marketScores = new Map((profile.markets || []).map((m) => [marketKey(m.label), m]));
  const seen = new Set();
  for (const label of [idea?.industry, idea?.niche]) {
    const key = marketKey(label);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const m = marketScores.get(key);
    if (!m) continue;
    score += 10 * Math.tanh(m.score / 4);
    if (m.score >= 2) reasons.push(`You like ${m.label} ideas`);
    if (m.score <= -2) reasons.push(`You often reject ${m.label}`);
  }

  const scores = scoresOf(idea);
  let dimTerm = 0;
  for (const dim of SCORE_DIMENSIONS) {
    const delta = profile.dimensionPreferences?.[dim] || 0;
    const value = scores[dim];
    if (!delta || !Number.isFinite(value)) continue;
    dimTerm += delta * (value - 5.5) * 0.8;
  }
  dimTerm = clamp(dimTerm, -10, 10);
  score += dimTerm;
  if (dimTerm >= 4) reasons.push('Scores look like the ideas you star');

  return { fit: Math.round(clamp(score, 0, 100)), reasons: reasons.slice(0, 3) };
}

/**
 * Text block injected into AI prompts so generation follows the user's taste.
 */
export function buildPreferenceGuidance(profile) {
  if (!profile || (profile.labels.positives + profile.labels.negatives === 0 && profile.recentSearches.length === 0)) {
    return '';
  }
  const lines = [`USER PREFERENCES (learned from what this user stars, deletes, and searches — follow them):`];

  if (profile.examples.liked.length) {
    lines.push(`- Ideas they starred (want more like these):`);
    for (const e of profile.examples.liked) {
      lines.push(`  • [${e.industry || e.niche}] ${e.problemSummary} → ${e.proposedMicroSaaS}`.slice(0, 260));
    }
  }
  if (profile.examples.disliked.length) {
    lines.push(`- Ideas they deleted (do NOT propose anything similar):`);
    for (const e of profile.examples.disliked) {
      const why = e.reason ? ` (reason: ${DELETE_REASON_LABELS[e.reason] || e.reason})` : '';
      lines.push(`  • [${e.industry || e.niche}] ${e.problemSummary}${why}`.slice(0, 260));
    }
  }
  if (profile.likedMarkets.length) {
    lines.push(`- Markets they favour: ${profile.likedMarkets.map((m) => m.label).join(', ')}.`);
  }
  for (const rule of profile.rules) lines.push(`- ${rule}`);
  return lines.join('\n');
}

/**
 * Weighted industry choice for Auto-Radar: favour liked, skip disliked,
 * keep 25% exploration so the profile does not collapse into one market.
 */
export function pickVerticalWithPreferences(candidates, profile, random = Math.random) {
  if (!candidates.length) return null;
  if (!profile?.active || random() < 0.25) {
    return candidates[Math.floor(random() * candidates.length)];
  }
  const scoreOf = new Map((profile.markets || []).map((m) => [marketKey(m.label), m.score]));
  const allowed = candidates.filter((v) => (scoreOf.get(marketKey(v.industry)) ?? 0) > -2);
  const pool = allowed.length ? allowed : candidates;
  const weights = pool.map((v) => Math.exp(clamp(scoreOf.get(marketKey(v.industry)) ?? 0, -4, 8) / 3));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = random() * total;
  for (let i = 0; i < pool.length; i++) {
    r -= weights[i];
    if (r <= 0) return pool[i];
  }
  return pool[pool.length - 1];
}

// ---------------------------------------------------------------------------
// DB-backed profile with cache + background recompute of personalFit
// ---------------------------------------------------------------------------

const PROFILE_TTL_MS = 5 * 60 * 1000;
let cachedProfile = null;
let cachedAt = 0;
let recomputeTimer = null;
let recomputeRunning = false;

export function invalidateProfile() {
  cachedProfile = null;
  cachedAt = 0;
}

export async function loadPreferenceProfile({ force = false } = {}) {
  if (!force && cachedProfile && Date.now() - cachedAt < PROFILE_TTL_MS) return cachedProfile;

  const since = new Date(Date.now() - EVENT_LOOKBACK_DAYS * DAY_MS);
  const [starred, rejected, events] = await Promise.all([
    Idea.find({ isBookmarked: true }).sort({ createdAt: -1 }).limit(300).select('+embedding').lean(),
    RejectedIdea.find({ weight: { $gt: 0 } })
      .sort({ createdAt: -1 })
      .limit(300)
      .select('+embedding')
      .lean(),
    FeedbackEvent.find({ createdAt: { $gte: since } })
      .sort({ createdAt: -1 })
      .limit(3000)
      .lean(),
  ]);

  const profile = buildProfileFromData({ starred, rejected, events });
  profile.semanticStats = cachedProfile?.semanticStats || lastSemanticStats;
  cachedProfile = profile;
  cachedAt = Date.now();
  return profile;
}

let lastSemanticStats = null;

function statsOf(values) {
  const valid = values.filter((v) => Number.isFinite(v));
  if (valid.length < 2) return null;
  const mean = valid.reduce((a, b) => a + b, 0) / valid.length;
  const std = Math.sqrt(valid.reduce((s, v) => s + (v - mean) ** 2, 0) / valid.length);
  return { mean, std };
}

/**
 * Recompute personalFit for every idea in the vault (debounced after feedback).
 */
export async function recomputeAllPersonalFit() {
  if (recomputeRunning) return;
  recomputeRunning = true;
  try {
    invalidateProfile();
    const profile = await loadPreferenceProfile({ force: true });

    if (embeddingsAvailable()) {
      const missing = await Idea.find({ embeddingVersion: { $ne: EMBEDDING_TEXT_VERSION } })
        .limit(200)
        .select('problemSummary proposedMicroSaaS targetCustomer')
        .lean();
      if (missing.length) {
        try {
          const vectors = await embedTexts(missing.map(ideaEmbeddingText));
          await Idea.bulkWrite(
            missing.map((idea, i) => ({
              updateOne: {
                filter: { _id: idea._id },
                update: { $set: { embedding: vectors[i], embeddingVersion: EMBEDDING_TEXT_VERSION } },
              },
            }))
          );
        } catch (err) {
          console.warn('[preferences] embedding backfill failed:', err?.message || err);
        }
      }
    }

    const ideas = await Idea.find().select('+embedding').lean();

    // Normalise semantic similarity against this vault so scores are comparable.
    const posSims = profile.centroids.positive
      ? ideas.map((i) => (i.embedding?.length ? cosineSimilarity(i.embedding, profile.centroids.positive) : NaN))
      : [];
    const negSims = profile.centroids.negative
      ? ideas.map((i) => (i.embedding?.length ? cosineSimilarity(i.embedding, profile.centroids.negative) : NaN))
      : [];
    lastSemanticStats = {
      positive: statsOf(posSims) || { mean: 0.6, std: 0.08 },
      negative: statsOf(negSims) || { mean: 0.6, std: 0.08 },
    };
    profile.semanticStats = lastSemanticStats;

    const ops = ideas.map((idea) => {
      const { fit, reasons } = computePersonalFit(idea, idea.embedding, profile);
      return {
        updateOne: {
          filter: { _id: idea._id },
          update: { $set: { personalFit: fit, personalFitReasons: reasons } },
        },
      };
    });
    if (ops.length) await Idea.bulkWrite(ops);
  } catch (err) {
    console.warn('[preferences] recompute failed:', err?.message || err);
  } finally {
    recomputeRunning = false;
  }
}

export function scheduleRecompute(delayMs = 4000) {
  invalidateProfile();
  if (recomputeTimer) clearTimeout(recomputeTimer);
  recomputeTimer = setTimeout(() => {
    recomputeTimer = null;
    void recomputeAllPersonalFit();
  }, delayMs);
  recomputeTimer.unref?.();
}

/**
 * Record one user action. Never throws (learning must not break the app).
 */
export async function recordFeedback({
  type,
  idea = null,
  ideaId = null,
  oneLinerId = null,
  niche = '',
  industry = '',
  reason = null,
  url = '',
}) {
  if (!FEEDBACK_EVENT_TYPES.includes(type)) return;
  try {
    await FeedbackEvent.create({
      type,
      ideaId: idea?._id || ideaId || null,
      oneLinerId,
      idea: idea ? ideaSnapshot(idea) : undefined,
      niche: String(niche || idea?.niche || '').slice(0, 160),
      industry: String(industry || idea?.industry || '').slice(0, 160),
      reason: DELETE_REASONS.includes(reason) ? reason : null,
      url: String(url || '').slice(0, 600),
    });
    // Only actions that change taste trigger a full recompute.
    if (['star', 'unstar', 'delete', 'oneliner_star', 'oneliner_delete', 'scan'].includes(type)) {
      scheduleRecompute();
    } else {
      invalidateProfile();
    }
  } catch (err) {
    console.warn('[preferences] could not record feedback:', err?.message || err);
  }
}

/**
 * Keep a memory of a deleted idea so it is never regenerated and (for explicit
 * deletes) so the app learns what the user dislikes.
 */
export async function rememberRejectedIdeas(ideas = [], { reason = null, weight = 1 } = {}) {
  if (ideas.length === 0) return;
  try {
    const docs = ideas.map((idea) => ({
      originalIdeaId: idea._id || null,
      niche: idea.niche || '',
      industry: idea.industry || '',
      problemSummary: idea.problemSummary || '',
      proposedMicroSaaS: idea.proposedMicroSaaS || '',
      targetCustomer: idea.targetCustomer || '',
      sourceUrls: idea.sourceUrls || [],
      scores: scoresOf(idea),
      reason: reason && (DELETE_REASONS.includes(reason) || reason === 'bulk_cleanup') ? reason : null,
      weight,
      embedding: Array.isArray(idea.embedding) && idea.embedding.length ? idea.embedding : undefined,
      embeddingVersion: idea.embeddingVersion,
    }));

    const missing = docs.filter((d) => !d.embedding);
    if (missing.length && embeddingsAvailable()) {
      try {
        const vectors = await embedTexts(missing.map(ideaEmbeddingText));
        missing.forEach((d, i) => {
          d.embedding = vectors[i];
          d.embeddingVersion = EMBEDDING_TEXT_VERSION;
        });
      } catch {
        // Lexical dedupe still covers it.
      }
    }
    await RejectedIdea.insertMany(docs);
  } catch (err) {
    console.warn('[preferences] could not remember rejected ideas:', err?.message || err);
  }
}

/** Rejected ideas for dedupe (both explicit and bulk). */
export async function loadRejectedForDedupe({ withEmbeddings = false, limit = 1000 } = {}) {
  const q = RejectedIdea.find().sort({ createdAt: -1 }).limit(limit);
  return withEmbeddings
    ? q.select('+embedding').lean()
    : q.select('problemSummary proposedMicroSaaS sourceUrls').lean();
}

/** Profile summary for the UI (no vectors). */
export async function getPreferenceSummary() {
  const profile = await loadPreferenceProfile();
  const { centroids: _c, semanticStats: _s, ...rest } = profile;
  return {
    ...rest,
    reasonLabels: DELETE_REASON_LABELS,
    personalizedIdeas: await Idea.countDocuments({ personalFit: { $ne: null } }),
  };
}

/**
 * Forget learned taste: clears the event log and turns explicit deletions into
 * dedupe-only memory (deleted ideas still will not be regenerated). Stars stay,
 * because they are your saved vault.
 */
export async function resetLearning() {
  await Promise.all([
    FeedbackEvent.deleteMany({}),
    RejectedIdea.updateMany({}, { $set: { weight: 0 } }),
    Idea.updateMany({}, { $set: { personalFit: null, personalFitReasons: [] } }),
  ]);
  lastSemanticStats = null;
  invalidateProfile();
  scheduleRecompute(500);
}
