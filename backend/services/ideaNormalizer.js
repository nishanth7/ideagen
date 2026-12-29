import { scorePainSignal } from './freeSearchService.js';
import { AUDIENCE_REACH, computeReachScore, GENERIC_WORKAROUNDS } from './marketReachService.js';
import {
  BUYER_TYPES,
  hasSpendSignal,
  isGroundedInText,
  MAX_WTP_WITHOUT_PAYMENT_EVIDENCE,
  normalizeEnum,
  PROBLEM_TYPES,
} from './sellabilityService.js';
import { inferPlatformFromUrl } from './webFetchUtils.js';

function clampScore(value, fallback = 6) {
  const num = Number(value);
  return Number.isFinite(num) ? Math.min(10, Math.max(1, Math.round(num))) : fallback;
}

/**
 * Canonical form for URL comparison: models often add/drop a trailing slash,
 * "www." or switch http/https when copying citations.
 */
export function canonicalUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  try {
    const u = new URL(raw);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    const pathname = u.pathname.replace(/\/+$/, '');
    return `${host}${pathname}${u.search}${u.hash}`.toLowerCase();
  } catch {
    return raw.toLowerCase().replace(/\/+$/, '');
  }
}

function formatDate(iso) {
  if (!iso) return 'unknown date';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? 'unknown date' : d.toISOString().slice(0, 10);
}

function formatEngagement(engagement) {
  if (!engagement) return '';
  const parts = [];
  if (engagement.score) parts.push(`${engagement.score} upvotes`);
  if (engagement.comments) parts.push(`${engagement.comments} replies`);
  return parts.length ? ` | ${parts.join(', ')}` : '';
}

// ---------------------------------------------------------------------------
// Prompts (shared by Gemini API and Antigravity CLI so both behave the same)
// ---------------------------------------------------------------------------

export const EXTRACTION_LIMITS = {
  deep: { maxSnippets: 28, maxSnippetChars: 900, maxTotalChars: 26000 },
  standard: { maxSnippets: 14, maxSnippetChars: 900, maxTotalChars: 14000 },
};

export function formatEvidenceSnippets(snippets = [], researchDepth = 'deep') {
  const limits = EXTRACTION_LIMITS[researchDepth] || EXTRACTION_LIMITS.deep;
  return snippets
    .slice(0, limits.maxSnippets)
    .map(
      (s, index) =>
        `[${index + 1}] [${s.platform || 'Web'} | ${formatDate(s.postedAt)}${formatEngagement(s.engagement)}] Title: ${s.title}\nURL: ${s.url}\nSnippet: ${String(s.content || '').slice(0, limits.maxSnippetChars)}`
    )
    .join('\n\n')
    .slice(0, limits.maxTotalChars);
}

const VC_PLATFORMS = new Set([
  'YC Startups',
  'YC RFS',
  'TechCrunch Venture',
  'Crunchbase News',
  'SEC Form D',
  'VC Thesis',
]);

export function buildIdeaExtractionPrompt({
  niche,
  snippets = [],
  existingIdeas = [],
  researchDepth = 'deep',
  preferenceGuidance = '',
  searchEngine = 'free',
}) {
  const hasVcSignals =
    searchEngine === 'vc' ||
    snippets.some((s) => VC_PLATFORMS.has(s?.platform) || /VC (Funded|Graveyard)/i.test(String(s?.content || '')));

  const existingNote = existingIdeas.length
    ? [
        ``,
        `Already Saved Ideas (DO NOT repeat, rephrase, or produce variants of these):`,
        ...existingIdeas.slice(0, 12).map((e) => `- [${e.niche}] ${e.problemSummary}`),
      ]
    : [];

  return [
    `You are a practical, skeptical Micro-SaaS advisor helping a solo developer find simple products that a LARGE group of people already pays to solve.`,
    `Analyze the live internet evidence snippets below for the topic: "${niche}".`,
    `Identify 2 to 4 genuinely DISTINCT Micro-SaaS ideas, each grounded in a DIFFERENT real user frustration shown in the snippets.`,
    `If the evidence only supports 1 solid idea, return 1. Never pad the list with weak or speculative ideas.`,
    ``,
    `EVIDENCE RULES (most important):`,
    `- Every idea MUST cite 1-4 sourceUrls copied EXACTLY from the "URL:" lines below. Strongly prefer ideas corroborated by 2+ independent sources/platforms (cross-checked demand, not a single passing post).`,
    `- Only use snippets where real users, buyers, or launch discussions reveal concrete workflow pain or funded market gaps. Ignore generic SEO listicles.`,
    `- incumbentTools: only tools actually NAMED in the snippets (or "spreadsheets"/"email"). Do not add tools from memory.`,
    `- Do not invent statistics, prices users pay, or time wasted that is not in the snippets.`,
    `- Prefer recent snippets and ones with more upvotes/replies; treat old or zero-engagement posts as weaker evidence.`,
    ...(hasVcSignals
      ? [
          ``,
          `VC & ANGEL TRANSLATION LENS (translate funded startups into REALISTIC solo Micro-SaaS):`,
          `- Do NOT pitch complex enterprise, biotech, hardware, or VC-only platforms a solo developer cannot build or sell.`,
          `- Instead use two solo wedges: (1) SMB Unbundle — if a YC/VC-funded startup sells bloated or $500+/mo enterprise software, propose the simple $19–$49/mo self-serve single-workflow tool for freelancers and 1–15 person businesses; (2) VC Graveyard / Launch Critique — if an inactive startup or Launch HN comments show real demand that lacked billion-dollar venture scale, propose a lean bootstrapped SaaS version.`,
        ]
      : []),
    ``,
    `AUDIENCE RULES (small audiences are the most common mistake):`,
    `- Pick problems shared by many businesses or freelancers across different trades (getting paid, booking, follow-ups, quotes, reviews, paperwork, scheduling), or everyday problems shared by millions of people who pay for apps (budgeting, meal planning, family schedules, fitness, studying, job search).`,
    `- When one trade describes an everyday problem others share, describe the shared problem and pitch the product for everyone who has it. Example: a landscaper chasing late payments points to payment reminders for any service business, not "invoicing for landscapers".`,
    `- Do not stretch it: only generalize when the same task really happens the same way for the other groups.`,
    `- audienceReach: "mass" = most small businesses or freelancers whatever their trade, or an everyday need of many millions of people; "industry" = one large industry with roughly 100,000+ businesses (online stores, restaurants, landlords) or a consumer group of 1 million+ people (new parents, students, dog owners); "narrow" = one specialty, job title or one tool's users. Be honest: narrow ideas are discarded, and mislabelled ones are caught by a second check.`,
    `- audienceExamples: 2 to 5 different buyer groups that have this exact problem, in plain words ("cleaning companies", "freelance designers", "parents of school-age children").`,
    `- Strongly prefer problems people ALREADY pay to solve: they name a paid tool they use, left or find too expensive, or they pay someone to do it. Existing paid competitors are a good sign, not a reason to skip.`,
    ``,
    `SELLABILITY RULES (an idea nobody will pay for is worthless — return fewer ideas, or none, rather than weak ones):`,
    `- The buyer is a business or working professional who loses money or billable time to this problem, or a consumer (buyerType "consumer") who already spends personal money on it.`,
    `- CONSUMER ideas must pass a higher bar: the snippets show people paying for an app or service for this, cancelling one because of price, or saying what they paid. Lost time, frustration or "I wish there was a free app" is not enough. Price them realistically (about $3-$15/month or $25-$80/year) and always fill firstCustomerChannel with a free way to reach them (a named community, app store search term or shareable feature).`,
    `- Skip minor annoyances and anything people expect to get free from their phone, bank or a big platform.`,
    `- Skip bugs, outages or missing features in ONE named product ("App X won't support browser Y", "Plugin Z crashes"). Its vendor will fix it, and cloning that product is not a micro-SaaS.`,
    `- App Store reviews and GitHub issues are complaints about one product. Use them only as supporting evidence of a wider workflow problem, never as the whole case.`,
    `- Good ideas are recurring jobs many businesses or households do by hand today (spreadsheets, email chasing, copy-paste, hiring a VA), or large groups priced out of or overwhelmed by today's tools.`,
    `- paymentEvidence must come from the snippets and name money, measured time or paid help: someone already paying for a tool, paying people or a VA, losing hours every week, or losing clients/revenue. "It is hard work" or "it is frustrating" is NOT proof. Leave it empty if there is none; that lowers the idea's score.`,
    `- The proposed product must be a simple standalone tool sold to that buyer — not a fix for someone else's app, not a browser extension for one website, not a generic "dashboard".`,
    ``,
    `CLARITY RULES:`,
    `- Simple, everyday English. No unexplained acronyms or jargon (say "insurance certificate", not "COI").`,
    `- targetCustomer: the whole group that has this problem ("Service businesses and freelancers who invoice clients"), not only the person who posted.`,
    `- problemSummary: 1-2 sentences describing what these people are stuck doing manually today. Max 30 words, ONE problem only.`,
    `- proposedMicroSaaS: the concrete 2-6 week MVP (e.g., "A simple upload portal with automated SMS/email reminders..."). Max 35 words, ONE product with ONE main job; never bundle two products. No buzzwords like "AI co-pilot" or "unified platform".`,
    `- SKIP ideas needing government licenses, medical/legal/HIPAA compliance, or deep enterprise IT integrations.`,
    `- firstCustomerChannel: name a concrete place to find the first 10 paying buyers (a specific subreddit, app marketplace, directory, or search query). Leave empty if you can't name one.`,
    `- ourAdvantageSummary: why buyers would switch from their current workaround (and why a free ChatGPT prompt or Google Sheet won't suffice). revenuePotential: realistic solo MRR math like "120 users × $29/mo = ~$3.5k MRR".`,
    ``,
    `SCORING (be honest — most ideas should land 4-7):`,
    `- 9-10 ONLY when snippets show users paying money today or losing 5+ hours/week.`,
    `- 5-7 for moderate, clearly described pain. 1-4 when evidence is thin or indirect.`,
    `- soloBuildability 1-4 if regulated, hardware-bound, or enterprise-integration heavy.`,
    ...(preferenceGuidance
      ? [``, preferenceGuidance, `(Preferences shape WHICH ideas you pick; never invent evidence to satisfy them.)`]
      : []),
    ...existingNote,
    ``,
    `Evidence Snippets:`,
    formatEvidenceSnippets(snippets, researchDepth),
  ].join('\n');
}

export function buildNicheSuggestionPrompt({
  targetIndustry = null,
  excludedNiches = [],
  topIdeas = [],
  trendingTitles = [],
  preferenceGuidance = '',
} = {}) {
  return [
    `You are an autonomous Micro-SaaS market scout.`,
    ...(preferenceGuidance ? [preferenceGuidance, ``] : []),
    targetIndustry
      ? `Target Industry Sector: "${targetIndustry}". Pick ONE crisp, searchable 2 to 3 word topic INSIDE "${targetIndustry}" (example style: "overdue invoices", "missed appointments", "quote follow-up", "receipt tracking").`
      : `Pick ONE crisp, searchable 2 to 3 word everyday topic.`,
    `The topic must be a problem that hundreds of thousands of small businesses or freelancers, or millions of consumers, share and already pay to solve. Never name a single trade, job title or obscure process.`,
    `Base your pick on a frustration visible in the Live Practitioner Threads below when possible.`,
    `Keep it short (2-3 everyday words) so forum searches match real discussions. Avoid jargon phrases.`,
    `Do NOT pick any niche already in Excluded Niches (or minor rewordings of them).`,
    ``,
    `Excluded Niches: ${excludedNiches.length ? excludedNiches.join(', ') : 'None yet'}`,
    ``,
    `Already Discovered Ideas (avoid overlap):`,
    topIdeas.length
      ? topIdeas
          .slice(0, 6)
          .map((i) => `- ${i.niche}: ${i.problemSummary}`)
          .join('\n')
      : '- None yet',
    ``,
    `Live Practitioner Threads Spotted Right Now:`,
    trendingTitles.length
      ? trendingTitles
          .slice(0, 12)
          .map((t) => `- ${t}`)
          .join('\n')
      : `- ${targetIndustry || 'Small business workflows'}`,
  ].join('\n');
}

export function buildIdeaVerificationPrompt({ ideas = [], sourceSnippets = [] }) {
  const snippetByUrl = new Map();
  for (const s of sourceSnippets) {
    const key = canonicalUrl(s?.url);
    if (key && !snippetByUrl.has(key)) snippetByUrl.set(key, s);
  }

  const blocks = ideas.map((idea, index) => {
    const quotes = (idea.evidenceQuotes || [])
      .map((q, i) => {
        const full = snippetByUrl.get(canonicalUrl(q.url));
        const fullText = full ? [full.title, full.content].filter(Boolean).join(' — ') : String(q.quote || '');
        return `   Quote ${i + 1} (${q.url}): "${fullText.slice(0, 1200)}"`;
      })
      .join('\n');
    return [
      `[Idea ${index}]`,
      `   Target customer: ${idea.targetCustomer}`,
      `   Buyer type: ${idea.buyerType || 'not stated'}`,
      `   Claimed audience: ${idea.audienceReach || 'not stated'}`,
      `   Claimed problem: ${idea.problemSummary}`,
      `   Proposed product: ${idea.proposedMicroSaaS}`,
      `   Price: ${idea.monetizationModel || 'not stated'}`,
      quotes || '   (no quotes)',
    ].join('\n');
  });

  return [
    `You are a strict fact-checker reviewing startup ideas that another AI generated from web snippets.`,
    `For EACH idea, decide whether the quoted evidence actually shows real people experiencing the claimed problem.`,
    ``,
    `Mark supported = false when ANY of these is true:`,
    `- The quotes are about a different problem, or only loosely related to it.`,
    `- The quotes are vendor marketing, a product announcement, or a listicle rather than a user describing pain.`,
    `- The idea's key claim (who suffers, what they do manually today) is not visible in the quotes.`,
    `The target customer may be broader than the person quoted, as long as the quoted task is an everyday one those customers do the same way.`,
    `Mark supported = true only when a reader of the quotes would agree this problem is real for this customer.`,
    ``,
    `Also judge audienceReach yourself, without trusting the claim: "mass" = most small businesses or freelancers in any trade, or many millions of people, have this problem; "industry" = one large industry with roughly 100,000+ businesses, or a consumer group of 1 million+ people; "narrow" = one specialty, job title or one tool's users.`,
    ``,
    `Separately, judge sellable: would the stated buyer plausibly pay for the proposed product? A business or working professional: $20+/month. A consumer: $3+/month or $25+/year of personal money.`,
    `Mark sellable = false when ANY of these is true:`,
    `- The problem is a bug, outage or missing feature in one specific product; its vendor will fix it, or users will just switch.`,
    `- The proposed product is a clone of the complained-about product, competing only on that one flaw.`,
    `- The buyer is a consumer and the quotes do not show people already spending money on this kind of app or service.`,
    `- The pain is a minor annoyance, or something people expect to get for free.`,
    `- A free built-in feature, a plugin, a one-time script, a Google Sheet template, or a simple ChatGPT prompt would solve it cleanly.`,
    `Be skeptical: most ideas generated from complaints are NOT sellable.`,
    ``,
    `confidence: 1-10. reason and sellableReason: one short sentence each. Return one verdict per idea using the same index numbers.`,
    ``,
    blocks.join('\n\n'),
  ].join('\n');
}

export function buildCompetitorResearchPrompt({ idea, competitorSnippets = [] }) {
  const snippetsText = competitorSnippets.length
    ? competitorSnippets
        .map((s, idx) => `[${idx + 1}] (${s.source}) ${s.name}${s.url ? ` | URL: ${s.url}` : ''}\n${s.summary}`)
        .join('\n\n')
    : 'No matching competitor listings were returned by live search.';

  const knownTools =
    Array.isArray(idea?.incumbentTools) && idea.incumbentTools.length
      ? idea.incumbentTools.join(', ')
      : 'None listed yet';

  return [
    `You are a careful Micro-SaaS market analyst helping a solo developer evaluate competition and realistic revenue.`,
    ``,
    `OUR IDEA:`,
    `- Niche: ${idea.niche}${idea.industry ? ` (${idea.industry})` : ''}`,
    `- Target Customer: ${idea.targetCustomer}`,
    `- Problem: ${idea.problemSummary}`,
    `- Our Product Pitch: ${idea.proposedMicroSaaS}`,
    `- Proposed Pricing: ${idea.monetizationModel}`,
    `- Tools mentioned by users: ${knownTools}`,
    ``,
    `LIVE WEB & APP STORE COMPETITOR SIGNALS:`,
    snippetsText,
    ``,
    `INSTRUCTIONS (STRICT HONESTY):`,
    `1. List 0 to 5 competing products ("similarProducts") that solve a similar workflow today. STRONGLY prefer products that appear in the signals above. You may add a well-known product from memory only if you are certain it exists and its exact name is correct. NEVER invent names. If buyers mainly use spreadsheets/WhatsApp, return [].`,
    `2. For EACH product:`,
    `   - pricing: public starting/typical price if shown in the signals or widely known; otherwise "Unknown".`,
    `   - estimatedRevenue: only a scale cue grounded in the signals (e.g., "~1,200 App Store reviews", "10k+ WordPress installs", "VC-backed") or "Not publicly disclosed". NEVER fabricate revenue numbers.`,
    `   - weakness: main user complaint — quote the signals when possible.`,
    `   - ourAdvantage: concrete 1-sentence reason a small customer would pick OUR focused product instead.`,
    `   - url: copy the exact URL from the signals if present, else the official homepage only if certain, else "".`,
    `3. ourAdvantageSummary: 1-2 plain-English sentences on our strongest edge vs. all alternatives combined.`,
    `4. revenuePotential: realistic solo-founder year-1 goal with unit math (e.g., "$3,000–$6,000 MRR (~100–200 shops × $29/mo)"). No hype.`,
  ].join('\n');
}

export function buildOneLinerPrompt({ ideas = [], existingOneLiners = [], focus = '', preferenceGuidance = '' }) {
  const ideaLines = ideas
    .slice(0, 75)
    .map((idea, i) => {
      const score = idea.validationScorecard?.totalScore
        ? `${idea.validationScorecard.totalScore}/50`
        : `${idea.willingnessToPayScore}/10`;
      const evidence = idea.validationScorecard?.evidenceScore
        ? `, evidence ${idea.validationScorecard.evidenceScore}/10`
        : '';
      const sector = idea.industry ? `${idea.industry} / ${idea.niche}` : idea.niche;
      return `[${i + 1}] (${sector} | ${score}${evidence}) Buyer: ${idea.targetCustomer} | Pain: ${idea.problemSummary} | Pitch: ${idea.proposedMicroSaaS} | Price: ${idea.monetizationModel}`;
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
    `Prefer ideas a large group would pay for over ideas for one specialty, then higher evidence scores. Do not invent new problems that are not in the list.`,
    focus?.trim()
      ? `Focus Filter / Research Angle: "${focus.trim()}". Prioritize ideas matching this angle.`
      : `Prioritize simple, everyday small-business, creator and paid consumer tools a solo developer can understand in 3 seconds and build in 2–6 weeks (skip obscure regulated/legal/medical/enterprise jargon).`,
    ``,
    `Rules:`,
    `- Write in PLAIN, CLEAR English. NO obscure acronyms (say "insurance certificate", "court deadline", etc.).`,
    `- Each oneLiner MUST be 1 crisp sentence (max ~140 chars): [Who it's for] + [What simple tool does] + [Why they pay].`,
    `- Score honestly (reserve 9-10 for standout simple, high-demand ideas; score hard/obscure ideas lower).`,
    `- Keep niche short (2-3 words) so the user can launch deeper live web research on it with 1 click.`,
    preferenceGuidance
      ? `
${preferenceGuidance}`
      : ``,
    existingLines ? `\nExisting One-Liners (DO NOT repeat or rephrase these):\n${existingLines}` : ``,
    ``,
    `Generated Vault Ideas (${ideas.length} total, showing top ${Math.min(75, ideas.length)}):`,
    ideaLines,
  ].join('\n');
}

// ---------------------------------------------------------------------------
// Normalizers
// ---------------------------------------------------------------------------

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
      pricing: String(item?.pricing || 'Unknown')
        .trim()
        .slice(0, 80),
      estimatedRevenue: String(item?.estimatedRevenue || 'Not publicly disclosed')
        .trim()
        .slice(0, 110),
      weakness: String(item?.weakness || '')
        .trim()
        .slice(0, 200),
      ourAdvantage: String(item?.ourAdvantage || '')
        .trim()
        .slice(0, 220),
      url,
    });
  }

  return cleaned;
}

/**
 * Keep only incumbent tools that are actually named in the evidence (hallucination guard).
 */
export function filterToolsMentionedInEvidence(tools = [], snippets = []) {
  const corpus = snippets
    .map((s) => `${s.title || ''} ${s.content || ''}`)
    .join(' \n ')
    .toLowerCase();
  return tools.filter((tool) => {
    const t = String(tool || '').trim();
    if (!t) return false;
    if (GENERIC_WORKAROUNDS.test(t)) return true;
    return corpus.includes(t.toLowerCase());
  });
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Deterministic 1-10 evidence strength from the snippets an idea cites:
 * number of independent sources, platform diversity, engagement, recency,
 * and complaint language. Independent of the model's self-assessment.
 */
export function computeEvidenceScore(citedSnippets = [], now = Date.now()) {
  if (citedSnippets.length === 0) return 1;

  const distinctSources = new Set(citedSnippets.map((s) => canonicalUrl(s.url))).size;
  const sourcePts = distinctSources >= 3 ? 3.5 : distinctSources === 2 ? 2.5 : 1;

  const platforms = new Set(citedSnippets.map((s) => s.platform || inferPlatformFromUrl(s.url))).size;
  const platformPts = platforms >= 3 ? 1.5 : platforms === 2 ? 1 : 0;

  const engagementTotal = citedSnippets.reduce(
    (sum, s) => sum + (Number(s.engagement?.score) || 0) + 2 * (Number(s.engagement?.comments) || 0),
    0
  );
  const engagementPts = Math.min(2, Math.log10(1 + engagementTotal) / 1.5);

  const ages = citedSnippets
    .map((s) => (s.postedAt ? new Date(s.postedAt).getTime() : NaN))
    .filter((t) => Number.isFinite(t))
    .map((t) => (now - t) / DAY_MS);
  let recencyPts = 0.5;
  if (ages.length > 0) {
    const newest = Math.min(...ages);
    recencyPts = newest <= 180 ? 1.5 : newest <= 365 ? 1 : newest <= 730 ? 0.5 : 0;
  }

  const maxPain = Math.max(...citedSnippets.map((s) => scorePainSignal(`${s.title || ''} ${s.content || ''}`)));
  const painPts = Math.min(1.5, (maxPain / 12) * 1.5);

  const total = sourcePts + platformPts + engagementPts + recencyPts + painPts;
  return Math.min(10, Math.max(1, Math.round(total)));
}

/**
 * Blend the model's five self-assessed scores (max 50), the measured evidence
 * score (1-10) and the market reach score (1-10) into a 50-point total:
 * 60% model, 20% evidence, 20% reach. Without a reach score: 70% / 30%.
 */
export function blendTotalScore(modelTotal, evidenceScore, reachScore = null) {
  const blended =
    typeof reachScore === 'number'
      ? Math.round(modelTotal * 0.6 + evidenceScore + reachScore)
      : Math.round(modelTotal * 0.7 + evidenceScore * 1.5);
  return Math.min(50, Math.max(5, blended));
}

/**
 * Normalize AI-extracted ideas: keep only citations that exist in the evidence,
 * drop ideas with no valid citation, attach verbatim quotes, compute scores.
 * @returns {{ ideas: Array, rejectedNoEvidence: number }}
 */
export function normalizeExtractedIdeas(rawIdeas, niche, snippets, industry = '', options = {}) {
  const { researchDepth = 'deep', now = Date.now() } = options;
  const snippetByUrl = new Map();
  for (const s of snippets) {
    const key = canonicalUrl(s?.url);
    if (key && !snippetByUrl.has(key)) {
      snippetByUrl.set(key, s);
    }
  }

  const ideas = [];
  let rejectedNoEvidence = 0;

  for (const item of (Array.isArray(rawIdeas) ? rawIdeas : []).slice(0, 4)) {
    const cited = [];
    const seen = new Set();
    for (const url of Array.isArray(item?.sourceUrls) ? item.sourceUrls : []) {
      const key = canonicalUrl(url);
      const snippet = snippetByUrl.get(key);
      if (!snippet || seen.has(key)) continue;
      seen.add(key);
      cited.push(snippet);
    }

    // No fabricated fallback: an idea that cites nothing real is not saved.
    if (cited.length === 0) {
      rejectedNoEvidence += 1;
      continue;
    }

    const sourceUrls = cited.map((s) => s.url).slice(0, 4);
    const evidenceQuotes = cited
      .slice(0, 4)
      .map((s) => {
        const text = String(s.content || s.title || '').trim();
        return text ? { url: s.url, quote: text.slice(0, 380) } : null;
      })
      .filter(Boolean);

    const sourcePlatforms = [...new Set(cited.map((s) => s.platform || inferPlatformFromUrl(s.url, s.query)))];

    const rawTools = Array.isArray(item.incumbentTools)
      ? [...new Set(item.incumbentTools.map((t) => String(t || '').trim()).filter(Boolean))]
      : [];
    const incumbentTools = filterToolsMentionedInEvidence(rawTools, snippets).slice(0, 4);

    const problemType = normalizeEnum(item.problemType, PROBLEM_TYPES);
    const buyerType = normalizeEnum(item.buyerType, BUYER_TYPES);
    // Proof only counts when it names real spend/time/help AND is grounded in cited snippets.
    const rawPaymentEvidence = String(item.paymentEvidence || '')
      .trim()
      .slice(0, 300);
    const citedCorpus = cited.map((s) => `${s.title || ''} ${s.content || ''}`).join(' \n ');
    const paymentEvidence =
      hasSpendSignal(rawPaymentEvidence) && isGroundedInText(rawPaymentEvidence, citedCorpus) ? rawPaymentEvidence : '';

    // Without proof that money or paid time is spent, cap the model's guess.
    const rawWtp = clampScore(item.willingnessToPayScore, 5);
    const willingnessToPayScore = paymentEvidence ? rawWtp : Math.min(rawWtp, MAX_WTP_WITHOUT_PAYMENT_EVIDENCE);
    const painFrequency = clampScore(item.painFrequency, willingnessToPayScore);
    const workaroundProof = clampScore(item.workaroundProof, 5);
    const competitorWeakness = clampScore(item.competitorWeakness, 5);
    const soloBuildability = clampScore(item.soloBuildability, 6);

    const modelScore = painFrequency + workaroundProof + competitorWeakness + willingnessToPayScore + soloBuildability;
    const evidenceScore = computeEvidenceScore(cited, now);
    const audienceReach = normalizeEnum(item.audienceReach, AUDIENCE_REACH);
    const reachScore = computeReachScore({ audienceReach, sourceUrls, paymentEvidence, incumbentTools });
    const totalScore = blendTotalScore(modelScore, evidenceScore, reachScore);

    const latestPost = cited
      .map((s) => (s.postedAt ? new Date(s.postedAt) : null))
      .filter((d) => d && !Number.isNaN(d.getTime()))
      .sort((a, b) => b - a)[0];

    ideas.push({
      niche: String(niche || '').trim(),
      industry: String(industry || '').trim(),
      problemSummary: String(item.problemSummary || '').trim(),
      targetCustomer: String(item.targetCustomer || '').trim(),
      proposedMicroSaaS: String(item.proposedMicroSaaS || '').trim(),
      monetizationModel: String(item.monetizationModel || 'Subscription ($29/mo)').trim(),
      willingnessToPayScore,
      problemType,
      buyerType,
      audienceReach,
      audienceExamples: (Array.isArray(item.audienceExamples) ? item.audienceExamples : [])
        .map((a) =>
          String(a || '')
            .trim()
            .slice(0, 60)
        )
        .filter(Boolean)
        .slice(0, 5),
      paymentEvidence,
      firstCustomerChannel: String(item.firstCustomerChannel || '')
        .trim()
        .slice(0, 220),
      incumbentTools,
      similarProducts: [],
      ourAdvantageSummary: String(item.ourAdvantageSummary || '').trim(),
      revenuePotential: String(item.revenuePotential || '').trim(),
      evidenceQuotes,
      validationScorecard: {
        painFrequency,
        workaroundProof,
        competitorWeakness,
        soloBuildability,
        modelScore,
        evidenceScore,
        reachScore,
        totalScore,
      },
      sourceUrls,
      sourcePlatforms,
      latestEvidenceAt: latestPost || null,
      researchDepth,
      signalsAnalyzedCount: snippets.length,
      verification: { status: 'unchecked', confidence: null, reason: '' },
      isBookmarked: false,
    });
  }

  return { ideas, rejectedNoEvidence };
}

/**
 * Map raw verifier output to one verdict per idea index (null where missing).
 */
export function normalizeVerificationVerdicts(rawList, ideaCount) {
  const verdicts = new Array(ideaCount).fill(null);
  if (!Array.isArray(rawList)) return verdicts;
  for (const v of rawList) {
    const index = Number(v?.index);
    if (!Number.isInteger(index) || index < 0 || index >= ideaCount) continue;
    if (typeof v?.supported !== 'boolean') continue;
    verdicts[index] = {
      supported: v.supported,
      confidence: clampScore(v.confidence, v.supported ? 6 : 3),
      reason: String(v.reason || '')
        .trim()
        .slice(0, 300),
      // Older judges (and the CLI on old schemas) may omit it: treat as sellable.
      sellable: typeof v.sellable === 'boolean' ? v.sellable : true,
      sellableReason: String(v.sellableReason || '')
        .trim()
        .slice(0, 300),
      audienceReach: normalizeEnum(v.audienceReach, AUDIENCE_REACH),
    };
  }
  return verdicts;
}

export function normalizeOneLiners(rawList = [], existingOneLiners = []) {
  const existingSet = new Set(
    existingOneLiners.map((o) =>
      String(o.oneLiner || '')
        .toLowerCase()
        .trim()
    )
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
