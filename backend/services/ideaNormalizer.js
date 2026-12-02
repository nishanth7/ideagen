import { inferPlatformFromUrl } from './webFetchUtils.js';

function clampScore(value, fallback = 6) {
  const num = Number(value);
  return Number.isFinite(num) ? Math.min(10, Math.max(1, Math.round(num))) : fallback;
}

export function normalizeSimilarProducts(rawList = []) {
  if (!Array.isArray(rawList)) return [];
  const seen = new Set();
  const cleaned = [];

  for (const item of rawList.slice(0, 6)) {
    const name = String(item?.name || '').trim();
    if (!name || name.length < 2) continue;

    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const rawUrl = String(item?.url || '').trim();
    const url = /^https?:\/\//i.test(rawUrl) ? rawUrl : '';

    cleaned.push({
      name: name.slice(0, 80),
      pricing: String(item?.pricing || 'Check pricing').trim().slice(0, 80),
      estimatedRevenue: String(item?.estimatedRevenue || 'Not publicly disclosed').trim().slice(0, 110),
      weakness: String(item?.weakness || '').trim().slice(0, 200),
      ourAdvantage: String(item?.ourAdvantage || '').trim().slice(0, 220),
      url,
    });
  }

  return cleaned;
}

export function buildCompetitorResearchPrompt({ idea, competitorSnippets = [] }) {
  const snippetsText = competitorSnippets.length
    ? competitorSnippets
        .map(
          (s, idx) =>
            `[${idx + 1}] (${s.source}) ${s.name}${s.url ? ` | URL: ${s.url}` : ''}\n${s.summary}`
        )
        .join('\n\n')
    : 'No matching App Store/WordPress/forum competitor listings returned — rely strictly on verified real-world SaaS products you know exist, or return [] if buyers mainly hack spreadsheets/manual work.';

  const knownTools = Array.isArray(idea?.incumbentTools) && idea.incumbentTools.length
    ? idea.incumbentTools.join(', ')
    : 'None listed yet';

  return [
    `You are a practical Micro-SaaS market analyst helping a solo developer evaluate competition and realistic revenue.`,
    ``,
    `OUR IDEA:`,
    `- Niche: ${idea.niche}${idea.industry ? ` (${idea.industry})` : ''}`,
    `- Target Customer: ${idea.targetCustomer}`,
    `- Problem: ${idea.problemSummary}`,
    `- Our Product Pitch: ${idea.proposedMicroSaaS}`,
    `- Proposed Pricing: ${idea.monetizationModel}`,
    `- Previously Mentioned Tools: ${knownTools}`,
    ``,
    `LIVE WEB & APP STORE COMPETITOR SIGNALS:`,
    snippetsText,
    ``,
    `INSTRUCTIONS (STRICT HONESTY & CLARITY):`,
    `1. List 0 to 5 REAL existing competing products ("similarProducts") that solve a similar workflow today (from the signals above OR well-known real SaaS tools like Jobber, Calendly, FreshBooks, etc.). NEVER invent fake company names. If people only use spreadsheets/WhatsApp and no real SaaS fits, return similarProducts: [].`,
    `2. For EACH similar product:`,
    `   - pricing: realistic public starting/typical price (e.g., "From $49/mo", "$15–$45/mo", "Free / $19/mo").`,
    `   - estimatedRevenue: honest ballpark scale or reported ARR/MRR + cue (e.g., "~$100M+ ARR (VC-backed)", "Est. $15k–$40k MRR (indie)", "~1,200 reviews (est. $20k+/mo)", or "Not publicly disclosed"). NEVER fabricate fake exact revenue numbers.`,
    `   - weakness: main user complaint (e.g., expensive, complex setup, built for large teams, outdated UI).`,
    `   - ourAdvantage: concrete 1-sentence reason a small customer would pick OUR focused Micro-SaaS instead of that competitor.`,
    `   - url: exact verified URL from the signals above (or official homepage if certain), otherwise "".`,
    `3. ourAdvantageSummary: 1-2 plain-English sentences explaining our strongest edge vs. all alternatives/spreadsheets combined.`,
    `4. revenuePotential: realistic solo-founder year-1 revenue goal with clear unit math (e.g., "$3,000–$6,000 MRR (~100–200 shops × $29/mo)"). Do NOT hype unrealistic multi-million targets.`,
  ].join('\n');
}

/**
 * Normalize AI-extracted Micro-SaaS ideas, attach verbatim evidence quotes from snippets,
 * and compute the 50-point behavioral validation scorecard.
 */
export function normalizeExtractedIdeas(rawIdeas, niche, snippets, industry = '', options = {}) {
  const { researchDepth = 'deep' } = options;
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
        return text ? { url, quote: text.slice(0, 380) } : null;
      })
      .filter(Boolean);

    const sourcePlatforms = [
      ...new Set(
        sourceUrls.map((url) => {
          const s = snippetByUrl.get(url);
          return s?.platform || inferPlatformFromUrl(url, s?.query);
        })
      ),
    ];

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

    const similarProducts = normalizeSimilarProducts(item.similarProducts);
    const mergedIncumbents =
      incumbentTools.length > 0
        ? incumbentTools
        : similarProducts.map((p) => p.name).slice(0, 4);

    return {
      niche: niche.trim(),
      industry: String(industry || '').trim(),
      problemSummary: String(item.problemSummary || '').trim(),
      targetCustomer: String(item.targetCustomer || '').trim(),
      proposedMicroSaaS: String(item.proposedMicroSaaS || '').trim(),
      monetizationModel: String(item.monetizationModel || 'Subscription ($29/mo)').trim(),
      willingnessToPayScore,
      incumbentTools: mergedIncumbents,
      similarProducts,
      ourAdvantageSummary: String(item.ourAdvantageSummary || '').trim(),
      revenuePotential: String(item.revenuePotential || '').trim(),
      evidenceQuotes,
      validationScorecard: {
        painFrequency,
        workaroundProof,
        competitorWeakness,
        soloBuildability,
        totalScore,
      },
      sourceUrls,
      sourcePlatforms,
      researchDepth,
      signalsAnalyzedCount: snippets.length,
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
