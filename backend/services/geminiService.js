import { GoogleGenAI, Type } from '@google/genai';

const IDEA_LIST_SCHEMA = {
  type: Type.ARRAY,
  description: 'List of 3 to 5 distinct, validated Micro-SaaS startup opportunities.',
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
      willingnessToPayScore: {
        type: Type.INTEGER,
        description: 'Estimated willingness-to-pay score from 1 (low) to 10 (urgent paid need) based on frustration intensity.',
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
      'willingnessToPayScore',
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
  const { signal, existingIdeas = [] } = options;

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
  const allowedUrls = new Set(snippets.map((s) => s.url));

  const formattedSnippets = snippets
    .slice(0, 15)
    .map(
      (s, index) =>
        `[${index + 1}] Title: ${s.title}\nURL: ${s.url}\nSnippet: ${s.content}`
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
    `You are an expert Micro-SaaS product strategist and market researcher.`,
    `Analyze the following live internet search snippets for the niche: "${niche}".`,
    `Identify 2 to 4 genuinely DISTINCT, concrete, non-generic Micro-SaaS opportunities grounded strictly in DIFFERENT user frustrations below.`,
    ``,
    `Rules:`,
    `- Each idea MUST solve a DIFFERENT core workflow bottleneck and cite DIFFERENT primary sourceUrls (never create 2-3 ideas from the same single post).`,
    `- Do NOT invent generic AI wrapper, marketing dashboard, or vague "audit/compliance" ideas unrelated to the snippets.`,
    `- Keep problemSummary punchy (1-2 sentences) and proposedMicroSaaS specific about the core feature.`,
    `- Only include URLs in sourceUrls that appear verbatim in the snippets below.`,
    `- Rate willingnessToPayScore honestly from 1 to 10 based on urgency, business value, and existing spend.`,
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

  const fallbackUrls = snippets.slice(0, 2).map((s) => s.url);
  const ideas = parsed.slice(0, 5).map((item) => {
    const validUrls = Array.isArray(item.sourceUrls)
      ? item.sourceUrls.filter((url) => typeof url === 'string' && allowedUrls.has(url))
      : [];

    const score = Number(item.willingnessToPayScore);
    const clampedScore = Number.isFinite(score)
      ? Math.min(10, Math.max(1, Math.round(score)))
      : 6;

    return {
      niche: niche.trim(),
      problemSummary: String(item.problemSummary || '').trim(),
      targetCustomer: String(item.targetCustomer || '').trim(),
      proposedMicroSaaS: String(item.proposedMicroSaaS || '').trim(),
      monetizationModel: String(item.monetizationModel || 'Subscription ($29/mo)').trim(),
      willingnessToPayScore: clampedScore,
      sourceUrls: validUrls.length > 0 ? [...new Set(validUrls)] : fallbackUrls,
      isBookmarked: false,
    };
  });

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
