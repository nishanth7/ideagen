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

export function buildOneLinerPrompt({ ideas = [], existingOneLiners = [], focus = '' }) {
  const ideaLines = ideas
    .slice(0, 75)
    .map((idea, i) => {
      const score = idea.validationScorecard?.totalScore
        ? `${idea.validationScorecard.totalScore}/50`
        : `${idea.willingnessToPayScore}/10`;
      const sector = idea.industry ? `${idea.industry} / ${idea.niche}` : idea.niche;
      return `[${i + 1}] (${sector} | ${score}) Buyer: ${idea.targetCustomer} | Pain: ${idea.problemSummary} | Pitch: ${idea.proposedMicroSaaS} | Price: ${idea.monetizationModel}`;
    })
    .join('\n')
    .slice(0, 14000);

  const existingLines = existingOneLiners
    .slice(0, 25)
    .map((o) => `- ${o.oneLiner}`)
    .join('\n');

  return [
    `You are a practical Micro-SaaS advisor helping a solo indie developer.`,
    `Review the generated ideas below and distill the 6 to 12 BEST, easiest-to-understand, solo-buildable SINGLE-LINE SaaS ideas.`,
    focus?.trim()
      ? `Focus Filter / Research Angle: "${focus.trim()}". Prioritize ideas matching this angle.`
      : `Prioritize simple, everyday B2B/creator/small-business tools a solo developer can understand in 3 seconds and build in 2–6 weeks (skip obscure regulated/legal/medical/enterprise jargon).`,
    ``,
    `Rules:`,
    `- Write in PLAIN, CLEAR English. NO obscure acronyms (no SOL, PACER, GDAP, FMCSA, ASC 606, COI—say "insurance certificate", "court deadline", etc.).`,
    `- Each oneLiner MUST be 1 crisp, crystal-clear sentence (max ~140 chars): [Who it's for] + [What simple tool does] + [Why they pay].`,
    `- Score honestly (reserve 9-10 for standout simple, high-demand ideas; score hard/obscure ideas lower).`,
    `- Keep niche short (2-3 words) so the user can launch deeper live web research on it with 1 click.`,
    existingLines
      ? `\nExisting One-Liners (DO NOT repeat or rephrase these):\n${existingLines}`
      : ``,
    ``,
    `Generated Vault Ideas (${ideas.length} total, showing top ${Math.min(75, ideas.length)}):`,
    ideaLines,
  ]
    .filter((line) => line !== undefined)
    .join('\n');
}

export function normalizeOneLiners(rawList = [], existingOneLiners = []) {
  const existingSet = new Set(
    existingOneLiners.map((o) => String(o.oneLiner || '').toLowerCase().trim())
  );

  const normalized = [];
  const seen = new Set();

  for (const item of rawList.slice(0, 20)) {
    const oneLiner = String(item?.oneLiner || '').trim();
    if (oneLiner.length < 18) continue;

    const key = oneLiner.toLowerCase();
    if (seen.has(key) || existingSet.has(key)) continue;
    seen.add(key);

    normalized.push({
      oneLiner,
      niche: String(item?.niche || '').trim(),
      industry: String(item?.industry || '').trim(),
      targetBuyer: String(item?.targetBuyer || '').trim(),
      monetizationHook: String(item?.monetizationHook || '$29/mo').trim(),
      viabilityScore: clampScore(item?.viabilityScore, 7),
      whyNow: String(item?.whyNow || '').trim(),
      sourceIdeaCount: Math.max(1, Math.round(Number(item?.sourceIdeaCount) || 1)),
      isBookmarked: false,
    });
  }

  return normalized;
}
