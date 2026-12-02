import { GoogleGenAI, Type } from '@google/genai';
import {
  buildCompetitorResearchPrompt,
  buildOneLinerPrompt,
  normalizeExtractedIdeas,
  normalizeOneLiners,
  normalizeSimilarProducts,
} from './ideaNormalizer.js';

const IDEA_LIST_SCHEMA = {
  type: Type.ARRAY,
  description: 'List of 2 to 4 distinct, validated Micro-SaaS startup opportunities.',
  items: {
    type: Type.OBJECT,
    properties: {
      problemSummary: {
        type: Type.STRING,
        description: 'Concise, specific headline and summary of the real user pain point discovered in the snippets.',
      },
      targetCustomer: {
        type: Type.STRING,
        description: 'Specific niche persona or buyer role experiencing this frustration.',
      },
      proposedMicroSaaS: {
        type: Type.STRING,
        description: 'Actionable, focused Micro-SaaS product pitch that directly solves this pain point.',
      },
      monetizationModel: {
        type: Type.STRING,
        description: 'Concrete pricing and revenue model (e.g., "$29/mo per seat", "$49/mo tiered SaaS").',
      },
      incumbentTools: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        description: '0 to 3 named existing tools, spreadsheets, or competitors mentioned in the snippets.',
      },
      similarProducts: {
        type: Type.ARRAY,
        description: '0 to 4 real existing competing products (return [] if only spreadsheets/manual work exist; never invent fake tools).',
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING, description: 'Real existing product name.' },
            pricing: { type: Type.STRING, description: 'Public starting or typical tier pricing.' },
            estimatedRevenue: { type: Type.STRING, description: 'Honest ballpark scale or public ARR/MRR estimate (never fabricate exact private numbers).' },
            weakness: { type: Type.STRING, description: 'Key user complaint or limitation of this competitor.' },
            ourAdvantage: { type: Type.STRING, description: 'Specific edge our Micro-SaaS has over this competitor.' },
            url: { type: Type.STRING, description: 'Official homepage URL if confident, else "".' },
          },
          required: ['name', 'pricing', 'estimatedRevenue', 'weakness', 'ourAdvantage', 'url'],
        },
      },
      ourAdvantageSummary: {
        type: Type.STRING,
        description: '1-2 plain-English sentences explaining why customers switch from existing tools/spreadsheets to our app.',
      },
      revenuePotential: {
        type: Type.STRING,
        description: 'Realistic solo-founder MRR estimate with simple math (e.g., "$3,000-$6,000 MRR (~100-200 customers x $29/mo)").',
      },
      painFrequency: {
        type: Type.INTEGER,
        description: 'Score 1-10 for how frequently users encounter this problem.',
      },
      workaroundProof: {
        type: Type.INTEGER,
        description: 'Score 1-10 for evidence of manual spreadsheets, Zapier, VAs, or paid workarounds.',
      },
      competitorWeakness: {
        type: Type.INTEGER,
        description: 'Score 1-10 for evidence of expensive, clunky, or 1-3 star incumbent gaps.',
      },
      willingnessToPayScore: {
        type: Type.INTEGER,
        description: 'Estimated willingness-to-pay score from 1 (low) to 10 (urgent paid need) based on frustration intensity.',
      },
      soloBuildability: {
        type: Type.INTEGER,
        description: 'Score 1-10 for feasibility of a solo founder shipping an MVP in 4-8 weeks.',
      },
      sourceUrls: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        description: '1 to 3 exact URLs from the provided search snippets that evidence this pain point.',
      },
    },
    required: [
      'problemSummary',
      'targetCustomer',
      'proposedMicroSaaS',
      'monetizationModel',
      'incumbentTools',
      'similarProducts',
      'ourAdvantageSummary',
      'revenuePotential',
      'painFrequency',
      'workaroundProof',
      'competitorWeakness',
      'willingnessToPayScore',
      'soloBuildability',
      'sourceUrls',
    ],
  },
};

function createAbortError() {
  const error = new Error('Scan stopped by user.');
  error.name = 'AbortError';
  error.statusCode = 499;
  return error;
}

/**
 * Extract 3-5 Micro-SaaS opportunities from Tavily snippets using Gemini structured outputs.
 * @param {string} niche
 * @param {Array<{ title: string, url: string, content: string }>} snippets
 * @param {{ signal?: AbortSignal }} [options]
 */
export async function extractMicroSaaSIdeas(niche, snippets, options = {}) {
  const { signal, existingIdeas = [], industry = '', researchDepth = 'deep' } = options;

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'your_gemini_api_key_here') {
    const error = new Error('GEMINI_API_KEY is missing or not configured in .env');
    error.statusCode = 500;
    throw error;
  }

  if (signal?.aborted) {
    throw createAbortError();
  }

  const ai = new GoogleGenAI({ apiKey });

  const maxSnippetsForPrompt = researchDepth === 'standard' ? 14 : 28;
  const formattedSnippets = snippets
    .slice(0, maxSnippetsForPrompt)
    .map(
      (s, index) =>
        `[${index + 1}] [${s.platform || 'Web'}] Title: ${s.title}\nURL: ${s.url}\nSnippet: ${s.content}`
    )
    .join('\n\n');

  const existingNote = existingIdeas.length
    ? [
        ``,
        `Already Saved Ideas (DO NOT repeat, rephrase, or produce variants of these):`,
        ...existingIdeas.slice(0, 12).map((e) => `- [${e.niche}] ${e.problemSummary}`),
      ]
    : [];

  const prompt = [
    `You are a practical Micro-SaaS advisor helping a solo indie developer find clear, useful, buildable SaaS products.`,
    `Analyze the following live internet search snippets for the niche: "${niche}".`,
    `Identify 2 to 4 genuinely DISTINCT, easy-to-understand Micro-SaaS ideas grounded strictly in DIFFERENT user frustrations below.`,
    ``,
    `STRICT QUALITY & CLARITY RULES:`,
    `- Write in simple, everyday English. AVOID obscure industry acronyms or corporate jargon (never output unexplained terms like SOL, PACER, GDAP, EWS, FMCSA, ASC 606, MRO, COI—use plain words like "insurance certificate", "overdue invoice", "booking reminder").`,
    `- Keep problemSummary crystal clear (1-2 simple sentences describing what the person is stuck doing manually today).`,
    `- Keep proposedMicroSaaS concrete about the exact 2-week MVP tool (e.g., "A simple upload portal with automated SMS/email reminders..."—NO vague buzzwords like "AI co-pilot", "readiness auditor", or "unified platform").`,
    `- SKIP ideas that require government licenses, medical/legal/HIPAA compliance, or deep enterprise IT integrations—focus on simple web apps a solo dev can ship in 2–6 weeks.`,
    `- Each idea MUST solve a DIFFERENT problem and cite DIFFERENT primary sourceUrls.`,
    `- Include similarProducts: list 0 to 4 REAL existing software products solving this today with their public pricing, honest ballpark scale/revenue (never invent exact private figures), main weakness, and ourAdvantage over each one. Return [] if buyers only use spreadsheets/WhatsApp.`,
    `- Include ourAdvantageSummary (why buyers pick our tool) and revenuePotential (realistic solo MRR math like "120 users × $29/mo = ~$3.5k MRR").`,
    `- Score HONESTLY (do NOT give everything 8 or 9): give 9-10 ONLY if users mention paying money today or wasting 5+ hrs/week; give 5-7 for moderate pain; give soloBuildability 1-4 if regulated/enterprise.`,
    ...existingNote,
    ``,
    `Evidence Snippets:`,
    formattedSnippets,
  ].join('\n');

  const model = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: IDEA_LIST_SCHEMA,
      temperature: 0.4,
      abortSignal: signal,
    },
  });

  if (signal?.aborted) {
    throw createAbortError();
  }

  const rawText = response.text;
  if (!rawText) {
    const error = new Error('Gemini returned an empty response.');
    error.statusCode = 502;
    throw error;
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const error = new Error('Failed to parse structured JSON output from Gemini.');
    error.statusCode = 502;
    throw error;
  }

  if (!Array.isArray(parsed) || parsed.length === 0) {
    const error = new Error('Gemini did not return any Micro-SaaS ideas.');
    error.statusCode = 502;
    throw error;
  }

  const ideas = normalizeExtractedIdeas(parsed, niche, snippets, industry, { researchDepth });

  const meta = response.usageMetadata || {};
  const promptTokens = Number(meta.promptTokenCount) || 0;
  const outputTokens = Number(meta.candidatesTokenCount) || 0;
  const thoughtsTokens = Number(meta.thoughtsTokenCount) || 0;
  const totalTokens =
    Number(meta.totalTokenCount) || promptTokens + outputTokens + thoughtsTokens;

  return {
    ideas,
    usage: {
      provider: 'gemini',
      model,
      promptTokens,
      outputTokens,
      thoughtsTokens,
      totalTokens,
    },
  };
}

const NICHE_SUGGESTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    niche: {
      type: Type.STRING,
      description: 'A specific, underserved B2B or prosumer Micro-SaaS niche (2 to 5 words) not in the excluded list.',
    },
    rationale: {
      type: Type.STRING,
      description: 'One concise sentence explaining the urgent workflow pain or market opportunity.',
    },
  },
  required: ['niche', 'rationale'],
};

/**
 * Use Gemini to dynamically suggest a fresh, high-potential niche based on live trending pain points.
 */
export async function suggestNicheWithGemini({
  targetIndustry = null,
  excludedNiches = [],
  topIdeas = [],
  trendingTitles = [],
  signal,
} = {}) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'your_gemini_api_key_here') {
    const error = new Error('GEMINI_API_KEY is missing or not configured in .env');
    error.statusCode = 500;
    throw error;
  }

  if (signal?.aborted) {
    throw createAbortError();
  }

  const ai = new GoogleGenAI({ apiKey });
  const model = process.env.GEMINI_MODEL || 'gemini-3.8-flash';

  const prompt = [
    `You are an autonomous Micro-SaaS market scout.`,
    targetIndustry
      ? `Target Industry Sector: "${targetIndustry}". Pick ONE crisp, searchable 2 to 3 word workflow topic INSIDE "${targetIndustry}" (example style: "dental billing", "freight detention", "shopify returns", "HVAC estimating").`
      : `Pick ONE crisp, searchable 2 to 3 word B2B or prosumer workflow topic.`,
    `Avoid overly narrow 4-5 word jargon phrases like "Independent Escrow Compliance Auditing" — keep it short (2-3 words) so live forum searches match real discussions.`,
    `Do NOT pick any niche already in Excluded Niches (or minor rewordings of them).`,
    ``,
    `Excluded Niches: ${excludedNiches.length ? excludedNiches.join(', ') : 'None yet'}`,
    ``,
    `Already Discovered Ideas (avoid overlap):`,
    topIdeas.length
      ? topIdeas.map((i) => `- ${i.niche}: ${i.problemSummary}`).slice(0, 6).join('\n')
      : '- None yet',
    ``,
    `Live Practitioner Threads Spotted Right Now:`,
    trendingTitles.length ? trendingTitles.map((t) => `- ${t}`).join('\n') : `- ${targetIndustry || 'Small business workflows'}`,
  ].join('\n');

  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: NICHE_SUGGESTION_SCHEMA,
      temperature: 0.7,
      abortSignal: signal,
    },
  });

  const parsed = JSON.parse(response.text || '{}');
  const niche = String(parsed.niche || '').trim();
  if (!niche) {
    throw new Error('Gemini did not return a niche suggestion.');
  }

  const meta = response.usageMetadata || {};
  const promptTokens = Number(meta.promptTokenCount) || 0;
  const outputTokens = Number(meta.candidatesTokenCount) || 0;
  const thoughtsTokens = Number(meta.thoughtsTokenCount) || 0;
  const totalTokens =
    Number(meta.totalTokenCount) || promptTokens + outputTokens + thoughtsTokens;

  return {
    niche,
    rationale: String(parsed.rationale || 'High-intent workflow bottleneck spotted in live threads.').trim(),
    usage: {
      provider: 'gemini',
      model,
      promptTokens,
      outputTokens,
      thoughtsTokens,
      totalTokens,
    },
  };
}

const ONE_LINER_LIST_SCHEMA = {
  type: Type.ARRAY,
  description: '6 to 15 crisp, non-overlapping single-line Micro-SaaS ideas.',
  items: {
    type: Type.OBJECT,
    properties: {
      oneLiner: { type: Type.STRING },
      niche: { type: Type.STRING },
      industry: { type: Type.STRING },
      targetBuyer: { type: Type.STRING },
      monetizationHook: { type: Type.STRING },
      viabilityScore: { type: Type.INTEGER },
      whyNow: { type: Type.STRING },
      sourceIdeaCount: { type: Type.INTEGER },
    },
    required: [
      'oneLiner',
      'niche',
      'industry',
      'targetBuyer',
      'monetizationHook',
      'viabilityScore',
      'whyNow',
      'sourceIdeaCount',
    ],
  },
};

/**
 * Distill all generated vault ideas into crisp single-line Micro-SaaS pitches via Gemini.
 */
export async function distillOneLinerIdeasWithGemini({
  ideas = [],
  existingOneLiners = [],
  focus = '',
  signal,
} = {}) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'your_gemini_api_key_here') {
    const error = new Error('GEMINI_API_KEY is missing or not configured in .env');
    error.statusCode = 500;
    throw error;
  }

  if (signal?.aborted) {
    throw createAbortError();
  }

  const ai = new GoogleGenAI({ apiKey });
  const model = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
  const prompt = buildOneLinerPrompt({ ideas, existingOneLiners, focus });

  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: ONE_LINER_LIST_SCHEMA,
      temperature: 0.4,
      abortSignal: signal,
    },
  });

  const parsed = JSON.parse(response.text || '[]');
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('Gemini did not return any single-line ideas.');
  }

  const meta = response.usageMetadata || {};
  const promptTokens = Number(meta.promptTokenCount) || 0;
  const outputTokens = Number(meta.candidatesTokenCount) || 0;
  const thoughtsTokens = Number(meta.thoughtsTokenCount) || 0;
  const totalTokens =
    Number(meta.totalTokenCount) || promptTokens + outputTokens + thoughtsTokens;

  return {
    oneLiners: normalizeOneLiners(parsed, existingOneLiners),
    usage: {
      provider: 'gemini',
      model,
      promptTokens,
      outputTokens,
      thoughtsTokens,
      totalTokens,
    },
  };
}

const COMPETITOR_RESEARCH_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    similarProducts: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          pricing: { type: Type.STRING },
          estimatedRevenue: { type: Type.STRING },
          weakness: { type: Type.STRING },
          ourAdvantage: { type: Type.STRING },
          url: { type: Type.STRING },
        },
        required: ['name', 'pricing', 'estimatedRevenue', 'weakness', 'ourAdvantage', 'url'],
      },
    },
    ourAdvantageSummary: { type: Type.STRING },
    revenuePotential: { type: Type.STRING },
  },
  required: ['similarProducts', 'ourAdvantageSummary', 'revenuePotential'],
};

/**
 * Analyze live competitor signals & market data for a specific Idea via Gemini.
 */
export async function researchCompetitorsWithGemini({
  idea,
  competitorSnippets = [],
  signal,
} = {}) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'your_gemini_api_key_here') {
    const error = new Error('GEMINI_API_KEY is missing or not configured in .env');
    error.statusCode = 500;
    throw error;
  }

  if (signal?.aborted) {
    throw createAbortError();
  }

  const ai = new GoogleGenAI({ apiKey });
  const model = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
  const prompt = buildCompetitorResearchPrompt({ idea, competitorSnippets });

  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: COMPETITOR_RESEARCH_SCHEMA,
      temperature: 0.3,
      abortSignal: signal,
    },
  });

  const parsed = JSON.parse(response.text || '{}');
  const meta = response.usageMetadata || {};
  const promptTokens = Number(meta.promptTokenCount) || 0;
  const outputTokens = Number(meta.candidatesTokenCount) || 0;
  const thoughtsTokens = Number(meta.thoughtsTokenCount) || 0;
  const totalTokens =
    Number(meta.totalTokenCount) || promptTokens + outputTokens + thoughtsTokens;

  return {
    similarProducts: normalizeSimilarProducts(parsed.similarProducts),
    ourAdvantageSummary: String(parsed.ourAdvantageSummary || '').trim(),
    revenuePotential: String(parsed.revenuePotential || '').trim(),
    usage: {
      provider: 'gemini',
      model,
      promptTokens,
      outputTokens,
      thoughtsTokens,
      totalTokens,
    },
  };
}
