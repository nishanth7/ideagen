function clampScore(value, fallback = 6) {
  const num = Number(value);
  return Number.isFinite(num) ? Math.min(10, Math.max(1, Math.round(num))) : fallback;
}

/**
 * Normalize AI-extracted Micro-SaaS ideas, attach verbatim evidence quotes from snippets,
 * and compute the 50-point behavioral validation scorecard.
 */
export function normalizeExtractedIdeas(rawIdeas, niche, snippets, industry = '') {
  const snippetByUrl = new Map();
  for (const s of snippets) {
    if (s?.url && !snippetByUrl.has(s.url)) {
      snippetByUrl.set(s.url, s);
    }
  }

  const fallbackUrls = snippets.slice(0, 2).map((s) => s.url).filter(Boolean);

  return rawIdeas.slice(0, 4).map((item) => {
    const validUrls = Array.isArray(item.sourceUrls)
      ? item.sourceUrls.filter((url) => typeof url === 'string' && snippetByUrl.has(url))
      : [];

    const sourceUrls = validUrls.length > 0 ? [...new Set(validUrls)] : fallbackUrls;

    const evidenceQuotes = sourceUrls
      .slice(0, 3)
      .map((url) => {
        const s = snippetByUrl.get(url);
        if (!s) return null;
        const text = String(s.content || s.title || '').trim();
        return text ? { url, quote: text.slice(0, 280) } : null;
      })
      .filter(Boolean);

    const incumbentTools = Array.isArray(item.incumbentTools)
      ? [...new Set(item.incumbentTools.map((t) => String(t || '').trim()).filter(Boolean))].slice(0, 4)
      : [];

    const willingnessToPayScore = clampScore(item.willingnessToPayScore, 6);
    const painFrequency = clampScore(item.painFrequency, willingnessToPayScore);
    const workaroundProof = clampScore(item.workaroundProof, 5);
    const competitorWeakness = clampScore(item.competitorWeakness, 5);
    const soloBuildability = clampScore(item.soloBuildability, 7);

    const totalScore =
      painFrequency +
      workaroundProof +
      competitorWeakness +
      willingnessToPayScore +
      soloBuildability;

    return {
      niche: niche.trim(),
      industry: String(industry || '').trim(),
      problemSummary: String(item.problemSummary || '').trim(),
      targetCustomer: String(item.targetCustomer || '').trim(),
      proposedMicroSaaS: String(item.proposedMicroSaaS || '').trim(),
      monetizationModel: String(item.monetizationModel || 'Subscription ($29/mo)').trim(),
      willingnessToPayScore,
      incumbentTools,
      evidenceQuotes,
      validationScorecard: {
        painFrequency,
        workaroundProof,
        competitorWeakness,
        soloBuildability,
        totalScore,
      },
      sourceUrls,
      isBookmarked: false,
    };
  });
}
