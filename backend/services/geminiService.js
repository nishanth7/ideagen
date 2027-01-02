import { GoogleGenAI, Type } from '@google/genai';
import {
  buildCompetitorResearchPrompt,
  buildIdeaExtractionPrompt,
  buildIdeaVerificationPrompt,
  buildNicheSuggestionPrompt,
  buildOneLinerPrompt,
  normalizeExtractedIdeas,
  normalizeOneLiners,
  normalizeSimilarProducts,
  normalizeVerificationVerdicts,
} from './ideaNormalizer.js';
import {
  buildEvidenceMatchPrompt,
  buildEvidenceQueriesPrompt,
  normalizeEvidenceMatches,
  normalizeEvidenceQueries,
} from './evidenceMatchService.js';
import { AUDIENCE_REACH } from './marketReachService.js';
import { BUYER_TYPES } from './sellabilityService.js';
import { createAbortError, createTimeoutError, withRetry, withTimeoutSignal } from './webFetchUtils.js';

const SCORE = (description) => ({
  type: Type.INTEGER,
  minimum: 1,
  maximum: 10,
  description,
});

const IDEA_LIST_SCHEMA = {
  type: Type.ARRAY,
  description:
    'List of 0 to 4 distinct, evidence-backed Micro-SaaS startup opportunities. Return an empty array if the evidence does not support any sellable idea.',
  minItems: 0,
  maxItems: 4,
  items: {
    type: Type.OBJECT,
    properties: {
      problemSummary: {
        type: Type.STRING,
        description: 'Concise, specific summary of the real user pain point discovered in the snippets.',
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
        description: 'Concrete pricing and revenue model (e.g., "$29/mo per seat").',
      },
      incumbentTools: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        maxItems: 3,
        description:
          '0 to 3 existing tools or competitors that are NAMED IN THE SNIPPETS. Do not add tools from memory.',
      },
      ourAdvantageSummary: {
        type: Type.STRING,
        description: '1-2 plain-English sentences explaining why customers would switch from their current workaround.',
      },
      revenuePotential: {
        type: Type.STRING,
        description:
          'Realistic solo-founder MRR estimate with simple math (e.g., "$3,000-$6,000 MRR (~100-200 customers x $29/mo)").',
      },
      painFrequency: SCORE('1-10: how frequently users encounter this problem.'),
      workaroundProof: SCORE('1-10: evidence of manual spreadsheets, Zapier, VAs, or paid workarounds.'),
      competitorWeakness: SCORE('1-10: evidence of expensive, clunky, or poorly reviewed incumbents.'),
      willingnessToPayScore: SCORE('1-10: willingness to pay based on frustration intensity and money mentioned.'),
      soloBuildability: SCORE('1-10: feasibility of a solo founder shipping an MVP in 4-8 weeks.'),
      sourceUrls: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        minItems: 1,
        maxItems: 4,
        description: '1 to 4 exact URLs copied verbatim from the evidence snippets that show this pain point.',
      },
      problemType: {
        type: Type.STRING,
        enum: ['workflow_gap', 'underserved_segment', 'vendor_bug', 'consumer_annoyance'],
        description:
          'What kind of problem this is. workflow_gap: recurring manual work many businesses or households do with spreadsheets, email or paid help because no fitting tool exists. underserved_segment: tools exist but are too expensive, complex or generic for this specific buyer. vendor_bug: a bug, outage or missing feature in ONE named product that its own vendor should fix. consumer_annoyance: a minor personal inconvenience people would not pay to fix (a consumer problem people DO pay for is workflow_gap or underserved_segment).',
      },
      buyerType: {
        type: Type.STRING,
        enum: ['business', 'professional', 'consumer', 'hobbyist'],
        description:
          'Who would pay. business: a company or team pays from a business budget. professional: a freelancer or self-employed person who earns money in this workflow. consumer: an individual who pays from personal money, including for a hobby they spend on. hobbyist: a hobby or side activity nobody pays for.',
      },
      paymentEvidence: {
        type: Type.STRING,
        description:
          'Short quote or close paraphrase FROM THE SNIPPETS proving money or paid time is already spent on this problem (paying for a tool, hiring help, hours lost per week, lost revenue or clients). Empty string if the snippets show none. Never invent it.',
      },
      audienceReach: {
        type: Type.STRING,
        enum: AUDIENCE_REACH,
        description:
          "How many buyers share this problem. mass: most small businesses or freelancers whatever their trade, or many millions of people. industry: one large industry with roughly 100,000+ businesses, or a consumer group of 1 million+ people. narrow: one specialty, job title or one tool's users.",
      },
      audienceExamples: {
        type: Type.ARRAY,
        maxItems: 5,
        items: { type: Type.STRING },
        description: '2 to 5 different buyer groups that have this exact problem, in plain words.',
      },
      firstCustomerChannel: {
        type: Type.STRING,
        description:
          'Concrete channel where a solo founder can reach the first 10 paying customers (e.g. a specific subreddit, marketplace, directory, or search query). Empty string if unclear.',
      },
    },
    required: [
      'problemSummary',
      'targetCustomer',
      'proposedMicroSaaS',
      'monetizationModel',
      'incumbentTools',
      'ourAdvantageSummary',
      'revenuePotential',
      'painFrequency',
      'workaroundProof',
      'competitorWeakness',
      'willingnessToPayScore',
      'soloBuildability',
      'sourceUrls',
      'problemType',
      'buyerType',
      'paymentEvidence',
      'audienceReach',
      'audienceExamples',
      'firstCustomerChannel',
    ],
  },
};

const NICHE_SUGGESTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    niche: {
      type: Type.STRING,
      description:
        'An everyday problem (2 to 3 words) that a very large number of businesses or consumers share and pay to solve, not in the excluded list.',
    },
    rationale: {
      type: Type.STRING,
      description: 'One concise sentence explaining the urgent workflow pain or market opportunity.',
    },
  },
  required: ['niche', 'rationale'],
};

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
      viabilityScore: SCORE('1-10 viability.'),
      whyNow: { type: Type.STRING },
      sourceIdeaCount: { type: Type.INTEGER, minimum: 1 },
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

const COMPETITOR_RESEARCH_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    similarProducts: {
      type: Type.ARRAY,
      maxItems: 6,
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

const VERIFICATION_SCHEMA = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      index: { type: Type.INTEGER, description: 'Index of the idea being judged (as given in the prompt).' },
      supported: {
        type: Type.BOOLEAN,
        description: 'True only if the quoted evidence clearly shows this exact pain point.',
      },
      confidence: SCORE('1-10 confidence that the evidence supports the idea.'),
      reason: { type: Type.STRING, description: 'One short sentence explaining the verdict.' },
      sellable: {
        type: Type.BOOLEAN,
        description:
          'True only if the stated buyer would plausibly pay for the proposed product: $20+/month for a business or professional, $3+/month or $25+/year for a consumer.',
      },
      sellableReason: { type: Type.STRING, description: 'One short sentence explaining the sellable verdict.' },
      audienceReach: {
        type: Type.STRING,
        enum: AUDIENCE_REACH,
        description:
          "How many buyers share this problem. mass: most small businesses or freelancers whatever their trade, or many millions of people. industry: one large industry with roughly 100,000+ businesses, or a consumer group of 1 million+ people. narrow: one specialty, job title or one tool's users.",
      },
    },
    required: ['index', 'supported', 'confidence', 'reason', 'sellable', 'sellableReason', 'audienceReach'],
  },
};

const EVIDENCE_QUERIES_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    queries: {
      type: Type.ARRAY,
      minItems: 1,
      maxItems: 4,
      items: { type: Type.STRING },
      description: 'Search phrases of 2 to 4 words, in the words of people who have the problem.',
    },
    subreddits: {
      type: Type.ARRAY,
      maxItems: 4,
      items: { type: Type.STRING },
      description: 'Existing subreddits where these people talk, without r/.',
    },
    buyerType: { type: Type.STRING, enum: BUYER_TYPES, description: 'Who would pay for the product.' },
  },
  required: ['queries', 'subreddits', 'buyerType'],
};

const EVIDENCE_MATCHES_SCHEMA = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      index: { type: Type.INTEGER, description: 'Number of the post, as given in the prompt.' },
      why: { type: Type.STRING, description: 'One short sentence: what the writer struggles with.' },
      sameProblem: { type: Type.BOOLEAN, description: "True if the writer has the customer's core problem." },
      quote: { type: Type.STRING, description: 'Sentence copied word for word from the post, or empty.' },
      spending: {
        type: Type.STRING,
        description: 'Words copied from the post about money, hired help or paid hours spent, or empty.',
      },
    },
    required: ['index', 'why', 'sameProblem', 'quote', 'spending'],
    propertyOrdering: ['index', 'why', 'sameProblem', 'quote', 'spending'],
  },
};

const EMBEDDING_DIMENSIONS = 256;

export function isGeminiConfigured() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  return Boolean(apiKey && apiKey !== 'your_gemini_api_key_here');
}

function getClient() {
  if (!isGeminiConfigured()) {
    const error = new Error('GEMINI_API_KEY is missing or not configured in .env');
    error.statusCode = 500;
    throw error;
  }
  return new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY.trim() });
}

function getModel() {
  return process.env.GEMINI_MODEL || 'gemini-3.8-flash';
}

function getTimeoutMs() {
  const raw = Number(process.env.GEMINI_TIMEOUT_MS);
  return Number.isFinite(raw) && raw > 0 ? raw : 90_000;
}

function getRetries() {
  const raw = Number(process.env.GEMINI_RETRIES);
  return Number.isFinite(raw) && raw >= 0 ? Math.min(5, raw) : 2;
}

function usageFrom(response, model) {
  const meta = response?.usageMetadata || {};
  const promptTokens = Number(meta.promptTokenCount) || 0;
  const outputTokens = Number(meta.candidatesTokenCount) || 0;
  const thoughtsTokens = Number(meta.thoughtsTokenCount) || 0;
  const totalTokens = Number(meta.totalTokenCount) || promptTokens + outputTokens + thoughtsTokens;
  return { provider: 'gemini', model, promptTokens, outputTokens, thoughtsTokens, totalTokens };
}

function addUsage(a, b) {
  if (!a) return b;
  if (!b) return a;
  return {
    ...a,
    promptTokens: a.promptTokens + b.promptTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    thoughtsTokens: (a.thoughtsTokens || 0) + (b.thoughtsTokens || 0),
    totalTokens: a.totalTokens + b.totalTokens,
  };
}

/**
 * Single hardened Gemini call path: timeout, retry with backoff on 429/5xx/timeouts,
 * and safe JSON parsing (malformed/truncated JSON is retried once too).
 * @returns {Promise<{ parsed: any, usage: object }>}
 */
export async function callGeminiJson({
  prompt,
  schema,
  temperature = 0.4,
  signal,
  label = 'Gemini',
  timeoutMs = getTimeoutMs(),
  retries = getRetries(),
}) {
  if (signal?.aborted) throw createAbortError();
  const ai = getClient();
  const model = getModel();
  let usage = null;

  return withRetry(
    async () => {
      const t = withTimeoutSignal(signal, timeoutMs);
      try {
        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: schema,
            temperature,
            abortSignal: t.signal,
          },
        });
        usage = addUsage(usage, usageFrom(response, model));

        const rawText = response.text;
        if (!rawText) {
          const error = new Error(`${label}: Gemini returned an empty response.`);
          error.statusCode = 502;
          error.retryableParse = true;
          throw error;
        }
        try {
          return { parsed: JSON.parse(rawText), usage };
        } catch {
          const error = new Error(`${label}: failed to parse structured JSON output from Gemini.`);
          error.statusCode = 502;
          error.retryableParse = true;
          throw error;
        }
      } catch (err) {
        if (signal?.aborted) throw createAbortError();
        if (t.didTimeout()) throw createTimeoutError(`${label} (Gemini)`, timeoutMs);
        throw err;
      } finally {
        t.cleanup();
      }
    },
    {
      retries,
      baseDelayMs: 1500,
      signal,
      shouldRetry: (err) =>
        err?.retryableParse === true ||
        (err?.name !== 'AbortError' &&
          // A daily quota will not recover within seconds: fail fast so 'auto' can fall back.
          !/PerDay|per day/i.test(String(err?.message || '')) &&
          (err?.name === 'TimeoutError' ||
            [408, 429, 500, 502, 503, 504].includes(Number(err?.status ?? err?.statusCode)) ||
            /rate limit|resource_exhausted|unavailable|overloaded|fetch failed|econnreset/i.test(
              String(err?.message || '')
            ))),
    }
  );
}

/**
 * Extract 2-4 Micro-SaaS opportunities from search snippets using Gemini structured outputs.
 */
export async function extractMicroSaaSIdeas(niche, snippets, options = {}) {
  const {
    signal,
    existingIdeas = [],
    industry = '',
    researchDepth = 'deep',
    preferenceGuidance = '',
    searchEngine = 'free',
  } = options;
  const prompt = buildIdeaExtractionPrompt({
    niche,
    snippets,
    existingIdeas,
    researchDepth,
    preferenceGuidance,
    searchEngine,
  });

  const { parsed, usage } = await callGeminiJson({
    prompt,
    schema: IDEA_LIST_SCHEMA,
    temperature: 0.4,
    signal,
    label: 'Idea extraction',
  });

  if (!Array.isArray(parsed)) {
    const error = new Error('Gemini did not return a structured array of Micro-SaaS ideas.');
    error.statusCode = 502;
    throw error;
  }

  if (parsed.length === 0) {
    return { ideas: [], rejectedNoEvidence: 0, usage };
  }

  const { ideas, rejectedNoEvidence } = normalizeExtractedIdeas(parsed, niche, snippets, industry, {
    researchDepth,
  });
  return { ideas, rejectedNoEvidence, usage };
}

/**
 * Use Gemini to suggest a fresh, high-potential niche based on live trending pain points.
 */
export async function suggestNicheWithGemini(options = {}) {
  const { parsed, usage } = await callGeminiJson({
    prompt: buildNicheSuggestionPrompt(options),
    schema: NICHE_SUGGESTION_SCHEMA,
    temperature: 0.7,
    signal: options.signal,
    label: 'Niche suggestion',
  });

  const niche = String(parsed?.niche || '').trim();
  if (!niche) {
    throw new Error('Gemini did not return a niche suggestion.');
  }

  return {
    niche,
    rationale: String(parsed?.rationale || 'High-intent workflow bottleneck spotted in live threads.').trim(),
    usage,
  };
}

/**
 * Distill vault ideas into crisp single-line Micro-SaaS pitches via Gemini.
 */
export async function distillOneLinerIdeasWithGemini({
  ideas = [],
  existingOneLiners = [],
  focus = '',
  preferenceGuidance = '',
  signal,
} = {}) {
  const { parsed, usage } = await callGeminiJson({
    prompt: buildOneLinerPrompt({ ideas, existingOneLiners, focus, preferenceGuidance }),
    schema: ONE_LINER_LIST_SCHEMA,
    temperature: 0.4,
    signal,
    label: 'One-liner distillation',
  });

  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('Gemini did not return any single-line ideas.');
  }

  return { oneLiners: normalizeOneLiners(parsed, existingOneLiners), usage };
}

/**
 * Analyze live competitor signals for a specific Idea via Gemini.
 */
export async function researchCompetitorsWithGemini({ idea, competitorSnippets = [], signal } = {}) {
  const { parsed, usage } = await callGeminiJson({
    prompt: buildCompetitorResearchPrompt({ idea, competitorSnippets }),
    schema: COMPETITOR_RESEARCH_SCHEMA,
    temperature: 0.2,
    signal,
    label: 'Competitor research',
  });

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Gemini did not return structured competitor analysis.');
  }

  return {
    similarProducts: normalizeSimilarProducts(parsed.similarProducts),
    ourAdvantageSummary: String(parsed.ourAdvantageSummary || '').trim(),
    revenuePotential: String(parsed.revenuePotential || '').trim(),
    usage,
  };
}

/**
 * Second-pass judge: checks each idea's claim against its cited evidence quotes.
 */
export async function verifyIdeasWithGemini({ ideas = [], sourceSnippets = [], signal } = {}) {
  if (ideas.length === 0) return { verdicts: [], usage: null };
  const { parsed, usage } = await callGeminiJson({
    prompt: buildIdeaVerificationPrompt({ ideas, sourceSnippets }),
    schema: VERIFICATION_SCHEMA,
    temperature: 0,
    signal,
    label: 'Evidence verification',
  });
  return { verdicts: normalizeVerificationVerdicts(parsed, ideas.length), usage };
}

/** Search phrases and subreddits for finding more posts about an idea's problem. */
export async function planEvidenceSearchWithGemini({ idea, signal } = {}) {
  const { parsed, usage } = await callGeminiJson({
    prompt: buildEvidenceQueriesPrompt({ idea }),
    schema: EVIDENCE_QUERIES_SCHEMA,
    temperature: 0.3,
    signal,
    label: 'Evidence search plan',
    // Short prompt and someone is waiting: fail over quickly when Gemini hangs.
    timeoutMs: 20_000,
    retries: 1,
  });
  return { ...normalizeEvidenceQueries(parsed), usage };
}

/** Which of the found posts show the same problem as the idea. */
export async function matchEvidenceWithGemini({ idea, candidates = [], signal } = {}) {
  const { parsed, usage } = await callGeminiJson({
    prompt: buildEvidenceMatchPrompt({ idea, candidates }),
    schema: EVIDENCE_MATCHES_SCHEMA,
    temperature: 0,
    signal,
    label: 'Evidence matching',
    timeoutMs: 45_000,
    retries: 1,
  });
  return { matches: normalizeEvidenceMatches(parsed, candidates), usage };
}

/**
 * Embed short texts for semantic dedupe. Returns one vector per input (or throws).
 */
export async function embedTextsWithGemini(texts = [], { signal } = {}) {
  if (texts.length === 0) return [];
  const ai = getClient();
  const model = process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-001';
  const vectors = [];

  // The embed endpoint accepts batches; keep them modest for reliability.
  for (let i = 0; i < texts.length; i += 50) {
    const batch = texts.slice(i, i + 50);
    const response = await withRetry(
      async () => {
        const t = withTimeoutSignal(signal, 30_000);
        try {
          return await ai.models.embedContent({
            model,
            contents: batch,
            config: {
              taskType: 'SEMANTIC_SIMILARITY',
              outputDimensionality: EMBEDDING_DIMENSIONS,
              abortSignal: t.signal,
            },
          });
        } catch (err) {
          if (signal?.aborted) throw createAbortError();
          if (t.didTimeout()) throw createTimeoutError('Embedding (Gemini)', 30_000);
          throw err;
        } finally {
          t.cleanup();
        }
      },
      { retries: 2, baseDelayMs: 1000, signal }
    );

    const embeddings = Array.isArray(response?.embeddings) ? response.embeddings : [];
    if (embeddings.length !== batch.length) {
      throw new Error('Gemini embedding response size mismatch.');
    }
    for (const e of embeddings) {
      vectors.push(Array.isArray(e?.values) ? e.values : []);
    }
  }

  return vectors;
}
