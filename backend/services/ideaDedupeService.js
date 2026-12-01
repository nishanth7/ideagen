const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'your', 'their',
  'they', 'have', 'has', 'are', 'was', 'were', 'been', 'will', 'would', 'could',
  'about', 'manual', 'manually', 'tool', 'software', 'platform', 'system', 'app',
  'micro', 'saas', 'automated', 'automation', 'workflow', 'tracking', 'management',
  'businesses', 'business', 'small', 'teams', 'users', 'using', 'without', 'lack',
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
  const setA = new Set(urlsA);
  let overlap = 0;
  for (const u of urlsB) {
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
      const sameSingleUrlInBatch = accepted.some(
        (a) => a.sourceUrls.length === 1 && a.sourceUrls[0] === candUrls[0]
      );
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
export function filterSoloQualityIdeas(ideas = [], { minSoloBuildability = 5, minTotalScore = 28 } = {}) {
  const kept = [];
  let filteredLowQuality = 0;

  for (const idea of ideas) {
    const solo = idea.validationScorecard?.soloBuildability ?? 7;
    const total = idea.validationScorecard?.totalScore ?? (idea.willingnessToPayScore * 5);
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
