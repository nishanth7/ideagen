import { canonicalUrl } from './ideaNormalizer.js';

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'into',
  'your',
  'their',
  'they',
  'have',
  'has',
  'are',
  'was',
  'were',
  'been',
  'will',
  'would',
  'could',
  'about',
  'manual',
  'manually',
  'tool',
  'software',
  'platform',
  'system',
  'app',
  'micro',
  'saas',
  'automated',
  'automation',
  'workflow',
  'tracking',
  'management',
  'businesses',
  'business',
  'small',
  'teams',
  'users',
  'using',
  'without',
  'lack',
]);

function tokenize(text) {
  return new Set(
    String(text || '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3 && !STOP_WORDS.has(w))
  );
}

function jaccardSimilarity(setA, setB) {
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function samePrimaryUrls(urlsA = [], urlsB = []) {
  if (!urlsA.length || !urlsB.length) return false;
  const setA = new Set(urlsA.map(canonicalUrl).filter(Boolean));
  let overlap = 0;
  for (const u of urlsB.map(canonicalUrl).filter(Boolean)) {
    if (setA.has(u)) overlap += 1;
  }
  return overlap > 0 && overlap >= Math.min(urlsA.length, urlsB.length);
}

/**
 * Filter candidate ideas against both each other (intra-batch) and existing MongoDB ideas
 * so near-duplicate concepts or single-URL clones are never saved.
 * @param {Array} candidates
 * @param {Array} existingIdeas
 * @returns {{ uniqueIdeas: Array, skippedCount: number }}
 */
export function filterDuplicateIdeas(candidates, existingIdeas = []) {
  const accepted = [];
  let skippedCount = 0;

  const existingRecords = existingIdeas.map((idea) => ({
    tokens: tokenize(`${idea.problemSummary} ${idea.proposedMicroSaaS}`),
    problemTokens: tokenize(idea.problemSummary),
    urls: Array.isArray(idea.sourceUrls) ? idea.sourceUrls : [],
  }));

  for (const candidate of candidates) {
    if (!candidate.problemSummary || !candidate.proposedMicroSaaS) {
      skippedCount += 1;
      continue;
    }

    const candTokens = tokenize(`${candidate.problemSummary} ${candidate.proposedMicroSaaS}`);
    const candProblemTokens = tokenize(candidate.problemSummary);
    const candUrls = Array.isArray(candidate.sourceUrls) ? candidate.sourceUrls : [];

    const pool = [
      ...existingRecords,
      ...accepted.map((a) => ({
        tokens: tokenize(`${a.problemSummary} ${a.proposedMicroSaaS}`),
        problemTokens: tokenize(a.problemSummary),
        urls: Array.isArray(a.sourceUrls) ? a.sourceUrls : [],
      })),
    ];

    let isDuplicate = false;
    for (const prev of pool) {
      const combinedSim = jaccardSimilarity(candTokens, prev.tokens);
      const problemSim = jaccardSimilarity(candProblemTokens, prev.problemTokens);
      const urlClone = samePrimaryUrls(candUrls, prev.urls);

      // Reject if strong semantic overlap OR exact same single source URL with any topic overlap
      if (combinedSim >= 0.38 || problemSim >= 0.42 || (urlClone && combinedSim >= 0.18)) {
        isDuplicate = true;
        break;
      }
    }

    // Also prevent saving multiple ideas from the exact same batch when they cite the exact same single URL
    if (!isDuplicate && candUrls.length === 1) {
      const sameSingleUrlInBatch = accepted.some((a) => a.sourceUrls.length === 1 && a.sourceUrls[0] === candUrls[0]);
      if (sameSingleUrlInBatch) {
        isDuplicate = true;
      }
    }

    if (isDuplicate) {
      skippedCount += 1;
    } else {
      accepted.push(candidate);
    }
  }

  return {
    uniqueIdeas: accepted,
    skippedCount,
  };
}

/**
 * Filter out low-buildability or weak-signal junk ideas in Auto-Radar mode
 * so only practical, solo-buildable ideas enter the vault.
 */
export function filterSoloQualityIdeas(
  ideas = [],
  {
    minSoloBuildability = Number(process.env.QUALITY_MIN_SOLO) || 5,
    // Blended 50-pt total (70% model / 30% measured evidence)
    minTotalScore = Number(process.env.QUALITY_MIN_TOTAL_SCORE) || 26,
  } = {}
) {
  const kept = [];
  let filteredLowQuality = 0;

  for (const idea of ideas) {
    const solo = idea.validationScorecard?.soloBuildability ?? 7;
    const total = idea.validationScorecard?.totalScore ?? idea.willingnessToPayScore * 5;
    if (solo < minSoloBuildability || total < minTotalScore) {
      filteredLowQuality += 1;
      continue;
    }
    kept.push(idea);
  }

  return {
    qualityIdeas: kept,
    filteredLowQuality,
  };
}

// ---------------------------------------------------------------------------
// Semantic (embedding) dedupe helpers — pure functions, easy to unit test.
// ---------------------------------------------------------------------------

/** Bump when ideaEmbeddingText changes: vectors built from different text are not comparable. */
export const EMBEDDING_TEXT_VERSION = 2;

/** Vectors that can be compared with newly embedded ideas. */
export function currentEmbeddings(docs = []) {
  return docs
    .filter((d) => d?.embeddingVersion === EMBEDDING_TEXT_VERSION && Array.isArray(d.embedding) && d.embedding.length)
    .map((d) => d.embedding);
}

export function ideaEmbeddingText(idea) {
  // Embed the core problem directly without shared boilerplate labels ("Problem: ... Product: ...")
  // that compress unrelated ideas into high baseline cosine similarity.
  const problem = String(idea?.problemSummary || '').trim();
  const pitch = String(idea?.proposedMicroSaaS || '').trim();
  return [problem, pitch].filter(Boolean).join(' — ');
}

export function cosineSimilarity(a = [], b = []) {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na === 0 || nb === 0 ? 0 : dot / (Math.sqrt(na) * Math.sqrt(nb));
}

// Calibrated on the vault with gemini-embedding-001: unrelated ideas score a
// median ~0.87 (p95 ~0.90) because they share the same "who / problem / product"
// shape, while true rewrites of one idea score >= 0.94. 0.88 dropped most new ideas.
export const DEFAULT_SEMANTIC_DUP_THRESHOLD = 0.94;

export function getSemanticDuplicateThreshold() {
  const raw = Number(process.env.SEMANTIC_DUP_THRESHOLD);
  return Number.isFinite(raw) && raw > 0 && raw < 1 ? raw : DEFAULT_SEMANTIC_DUP_THRESHOLD;
}

/**
 * Given candidate vectors and existing vectors, return which candidates to keep.
 * A candidate is a duplicate if it is too similar to any existing idea OR to a
 * candidate already accepted in this batch.
 * @returns {{ keepIndexes: number[], duplicateIndexes: number[], maxSimilarities: number[] }}
 */
export function selectSemanticallyUnique(
  candidateVectors = [],
  existingVectors = [],
  threshold = DEFAULT_SEMANTIC_DUP_THRESHOLD
) {
  const keepIndexes = [];
  const duplicateIndexes = [];
  const maxSimilarities = [];
  const acceptedVectors = [];

  candidateVectors.forEach((vec, index) => {
    let maxSim = 0;
    for (const other of existingVectors) {
      maxSim = Math.max(maxSim, cosineSimilarity(vec, other));
      if (maxSim >= threshold) break;
    }
    if (maxSim < threshold) {
      for (const other of acceptedVectors) {
        maxSim = Math.max(maxSim, cosineSimilarity(vec, other));
        if (maxSim >= threshold) break;
      }
    }
    maxSimilarities.push(maxSim);
    if (!vec?.length || maxSim < threshold) {
      keepIndexes.push(index);
      if (vec?.length) acceptedVectors.push(vec);
    } else {
      duplicateIndexes.push(index);
    }
  });

  return { keepIndexes, duplicateIndexes, maxSimilarities };
}
