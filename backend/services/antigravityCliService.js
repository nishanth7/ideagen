import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildCompetitorResearchPrompt,
  buildOneLinerPrompt,
  normalizeExtractedIdeas,
  normalizeOneLiners,
  normalizeSimilarProducts,
} from './ideaNormalizer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_PATH = path.resolve(__dirname, '../schemas/ideas.schema.json');
const NICHE_SCHEMA_PATH = path.resolve(__dirname, '../schemas/nicheSuggestion.schema.json');
const ONE_LINERS_SCHEMA_PATH = path.resolve(__dirname, '../schemas/oneLiners.schema.json');
const COMPETITORS_SCHEMA_PATH = path.resolve(__dirname, '../schemas/competitors.schema.json');

function createAbortError() {
  const error = new Error('Scan stopped by user.');
  error.name = 'AbortError';
  error.statusCode = 499;
  return error;
}

/**
 * Locate the Antigravity CLI (`agy`) binary on PATH or common install locations.
 * @returns {string | null}
 */
export function resolveAgyBinary() {
  const configured = process.env.AGY_CLI_PATH?.trim();
  if (configured && fs.existsSync(configured)) {
    return configured;
  }

  const isWin = process.platform === 'win32';
  const lookupCmd = isWin ? 'where.exe' : 'which';

  try {
    const output = execFileSync(lookupCmd, ['agy'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 3000,
    });
    const firstMatch = output
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean);
    if (firstMatch) {
      return firstMatch;
    }
  } catch {
    // Not found on PATH; check common install locations below
  }

  const home = os.homedir();
  const candidates = isWin
    ? [
        path.join(process.env.LOCALAPPDATA || '', 'agy', 'bin', 'agy.exe'),
        path.join(home, 'AppData', 'Local', 'agy', 'bin', 'agy.exe'),
        path.join(home, '.local', 'bin', 'agy.exe'),
        path.join(home, '.local', 'bin', 'agy.cmd'),
        path.join(home, '.antigravity-cli', 'agy.exe'),
        path.join(process.env.LOCALAPPDATA || '', 'Programs', 'antigravity-cli', 'agy.exe'),
      ]
    : [
        path.join(home, '.local', 'bin', 'agy'),
        '/usr/local/bin/agy',
        '/opt/homebrew/bin/agy',
      ];

  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return null;
}

function extractIdeasFromCliPayload(payload) {
  if (Array.isArray(payload?.structured_output?.ideas)) {
    return payload.structured_output.ideas;
  }
  if (Array.isArray(payload?.structured_output)) {
    return payload.structured_output;
  }

  const rawText = typeof payload?.response === 'string' ? payload.response.trim() : '';
  if (!rawText) return null;

  const text = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();

  // Handle multiple newline-delimited JSON objects or fenced blocks
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .reverse();

  for (const line of lines) {
    try {
      const parsed = JSON.parse(line);
      if (Array.isArray(parsed)) return parsed;
      if (Array.isArray(parsed?.ideas)) return parsed.ideas;
    } catch {
      // Try next line
    }
  }

  const jsonMatch = text.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
  if (!jsonMatch) return null;

  try {
    const parsed = JSON.parse(jsonMatch[0]);
    if (Array.isArray(parsed)) return parsed;
    if (Array.isArray(parsed?.ideas)) return parsed.ideas;
  } catch {
    return null;
  }
  return null;
}

let cachedAutoModel = undefined;

function resolveAgyModel(agyBin) {
  const configured = process.env.AGY_MODEL?.trim();
  if (configured) return configured;

  if (cachedAutoModel !== undefined) {
    return cachedAutoModel;
  }

  try {
    const out = execFileSync(agyBin, ['models'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 8000,
    });
    const ids = out
      .split(/\r?\n/)
      .map((line) => line.trim().split(/\s+/)[0])
      .filter(Boolean);

    const preferredOrder = [
      'gemini-3.8-flash-low',
      'gemini-3.8-flash-medium',
      'gemini-4-hydrogen-low',
      'gemini-4-hydrogen-medium',
    ];
    for (const candidate of preferredOrder) {
      if (ids.includes(candidate)) {
        cachedAutoModel = candidate;
        return cachedAutoModel;
      }
    }
    cachedAutoModel = ids[0] || null;
  } catch {
    cachedAutoModel = null;
  }

  return cachedAutoModel;
}

async function runAgyPrompt({ promptInstruction, schemaPath, signal }) {
  if (signal?.aborted) {
    throw createAbortError();
  }

  const agyBin = resolveAgyBinary();
  if (!agyBin) {
    const installHint =
      process.platform === 'win32'
        ? 'Install it in PowerShell with: irm https://antigravity.google/cli/install.ps1 | iex (then run "agy" once to sign in), or set AGY_CLI_PATH in backend/.env.'
        : 'Install it with: curl -fsSL https://antigravity.google/cli/install.sh | bash (then run "agy" once to sign in), or set AGY_CLI_PATH in backend/.env.';
    const error = new Error(`Antigravity CLI (agy) is not installed or not on PATH. ${installHint}`);
    error.statusCode = 500;
    throw error;
  }

  const agyModel = resolveAgyModel(agyBin);
  const args = [
    '-p',
    promptInstruction,
    '--output-format',
    'json',
    '--json-schema',
    schemaPath,
    '--disable-slash-commands',
  ];
  if (agyModel) {
    args.push('--model', agyModel);
  }

  const envelope = await new Promise((resolve, reject) => {
    const child = spawn(agyBin, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    let stdout = '';
    let stderr = '';
    let settled = false;

    const cleanup = () => {
      signal?.removeEventListener('abort', onAbort);
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      try {
        child.kill();
      } catch {
        // Ignore kill failures
      }
      reject(createAbortError());
    };

    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(`Failed to launch Antigravity CLI (${agyBin}): ${err.message}`));
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      cleanup();

      const trimmed = stdout.trim();
      if (!trimmed) {
        const msg = stderr.trim() || `Antigravity CLI exited with code ${code} and no output.`;
        const error = new Error(msg);
        error.statusCode = 502;
        reject(error);
        return;
      }

      try {
        const parsed = JSON.parse(trimmed);
        if (parsed.status && parsed.status !== 'SUCCESS') {
          const error = new Error(
            parsed.error || `Antigravity CLI returned status ${parsed.status}.`
          );
          error.statusCode = 502;
          reject(error);
          return;
        }
        resolve(parsed);
      } catch {
        const msg = stderr.trim() || `Unexpected non-JSON output from Antigravity CLI: ${trimmed.slice(0, 200)}`;
        const error = new Error(msg);
        error.statusCode = 502;
        reject(error);
      }
    });
  });

  const usageObj = envelope?.usage || {};
  const promptTokens = Number(usageObj.input_tokens) || 0;
  const outputTokens = Number(usageObj.output_tokens) || 0;
  const thoughtsTokens = Number(usageObj.thinking_tokens) || 0;
  const totalTokens =
    Number(usageObj.total_tokens) || promptTokens + outputTokens + thoughtsTokens;

  return {
    envelope,
    usage: {
      provider: 'antigravity-cli',
      model: agyModel || 'antigravity-cli',
      promptTokens,
      outputTokens,
      thoughtsTokens,
      totalTokens,
    },
  };
}

/**
 * Extract 3-5 Micro-SaaS opportunities using Antigravity CLI (`agy`) in headless print mode.
 * @param {string} niche
 * @param {Array<{ title: string, url: string, content: string }>} snippets
 * @param {{ signal?: AbortSignal }} [options]
 */
export async function extractIdeasWithAntigravityCli(niche, snippets, options = {}) {
  const { signal, existingIdeas = [], industry = '', researchDepth = 'deep' } = options;

  const maxSnippets = researchDepth === 'standard' ? 14 : 26;
  const formattedSnippets = snippets
    .slice(0, maxSnippets)
    .map(
      (s, index) =>
        `[${index + 1}] [${s.platform || 'Web'}] Title: ${s.title}\nURL: ${s.url}\nSnippet: ${String(s.content || '').slice(0, 850)}`
    )
    .join('\n\n')
    .slice(0, 24000);

  const existingNote = existingIdeas.length
    ? [
        ``,
        `Already Saved Ideas (DO NOT repeat, rephrase, or produce variants of these):`,
        ...existingIdeas.slice(0, 10).map((e) => `- [${e.niche}] ${e.problemSummary}`),
      ]
    : [];

  const promptInstruction = [
    `You are a practical Micro-SaaS advisor helping a solo indie developer. Do NOT run shell commands or inspect workspace files; analyze ONLY the Evidence Snippets below.`,
    `For niche "${niche}", return 2 to 4 genuinely DISTINCT, easy-to-understand Micro-SaaS ideas.`,
    `RULES: Write in plain everyday English (NO obscure acronyms like SOL, PACER, GDAP, EWS, FMCSA, ASC 606, COI—use plain words). Describe the exact 2-4 week MVP (no vague "AI co-pilot" or "platform" fluff). Skip heavy regulated/enterprise ideas. Each idea MUST solve a DIFFERENT problem with DIFFERENT sourceUrls. Score honestly—do not inflate every idea to 8-9.`,
    `COMPETITORS & REVENUE: For each idea, populate similarProducts (0-4 real existing software products with pricing, honest ballpark estimatedRevenue scale—never invent fake private revenue—main weakness, ourAdvantage, and homepage url or ""); if people only use spreadsheets, return similarProducts: []. Also include ourAdvantageSummary (why buyers switch) and revenuePotential (realistic solo MRR math like "120 users x $29/mo = ~$3.5k MRR").`,
    `Only include URLs in sourceUrls that appear verbatim in the Evidence Snippets.`,
    ...existingNote,
    ``,
    `Evidence Snippets:`,
    formattedSnippets,
  ].join('\n');

  const { envelope, usage } = await runAgyPrompt({
    promptInstruction,
    schemaPath: SCHEMA_PATH,
    signal,
  });

  const rawIdeas = extractIdeasFromCliPayload(envelope);
  if (!Array.isArray(rawIdeas) || rawIdeas.length === 0) {
    const error = new Error('Antigravity CLI did not return structured Micro-SaaS ideas.');
    error.statusCode = 502;
    throw error;
  }

  return {
    ideas: normalizeExtractedIdeas(rawIdeas, niche, snippets, industry, { researchDepth }),
    usage,
  };
}

/**
 * Use Antigravity CLI (`agy`) to dynamically suggest a fresh, high-potential niche.
 */
export async function suggestNicheWithAntigravityCli({
  targetIndustry = null,
  excludedNiches = [],
  topIdeas = [],
  trendingTitles = [],
  signal,
} = {}) {
  const promptInstruction = [
    `You are an autonomous Micro-SaaS market scout. Do NOT run shell commands or inspect workspace files.`,
    targetIndustry
      ? `Target Industry Sector: "${targetIndustry}". Pick ONE crisp, searchable 2 to 3 word workflow topic INSIDE "${targetIndustry}" (example style: "dental billing", "freight detention", "shopify returns", "HVAC estimating").`
      : `Pick ONE crisp, searchable 2 to 3 word B2B or prosumer workflow topic.`,
    `Avoid 4-5 word jargon phrases like "Compliance Auditing" — keep it short (2-3 words) so real forum discussions match.`,
    `Do NOT pick any niche already in Excluded Niches.`,
    `Excluded Niches: ${excludedNiches.length ? excludedNiches.join(', ') : 'None yet'}`,
    `Already Discovered Ideas (avoid overlap): ${topIdeas.length ? topIdeas.map((i) => `${i.niche}: ${i.problemSummary}`).slice(0, 5).join(' | ') : 'None yet'}`,
    `Live Practitioner Threads: ${trendingTitles.length ? trendingTitles.slice(0, 10).join(' | ') : targetIndustry || 'B2B workflow bottlenecks'}`,
  ].join('\n');

  const { envelope, usage } = await runAgyPrompt({
    promptInstruction,
    schemaPath: NICHE_SCHEMA_PATH,
    signal,
  });

  let parsed = envelope?.structured_output;
  if (!parsed?.niche && typeof envelope?.response === 'string') {
    const cleaned = envelope.response.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        parsed = JSON.parse(match[0]);
      } catch {
        parsed = null;
      }
    }
  }

  const niche = String(parsed?.niche || '').trim();
  if (!niche) {
    throw new Error('Antigravity CLI did not return a niche suggestion.');
  }

  return {
    niche,
    rationale: String(parsed?.rationale || 'High-intent workflow bottleneck spotted in live threads.').trim(),
    usage,
  };
}

/**
 * Distill all generated vault ideas into crisp single-line Micro-SaaS pitches via Antigravity CLI (`agy`).
 */
export async function distillOneLinerIdeasWithAntigravityCli({
  ideas = [],
  existingOneLiners = [],
  focus = '',
  signal,
} = {}) {
  const promptInstruction = [
    `Do NOT run shell commands or inspect workspace files; analyze ONLY the generated ideas listed below.`,
    buildOneLinerPrompt({ ideas, existingOneLiners, focus }),
  ].join('\n');

  const { envelope, usage } = await runAgyPrompt({
    promptInstruction,
    schemaPath: ONE_LINERS_SCHEMA_PATH,
    signal,
  });

  let rawList = null;
  if (Array.isArray(envelope?.structured_output?.oneLiners)) {
    rawList = envelope.structured_output.oneLiners;
  } else if (Array.isArray(envelope?.structured_output)) {
    rawList = envelope.structured_output;
  } else if (typeof envelope?.response === 'string') {
    const cleaned = envelope.response.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    const lines = cleaned.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).reverse();
    for (const line of lines) {
      try {
        const parsed = JSON.parse(line);
        if (Array.isArray(parsed?.oneLiners)) {
          rawList = parsed.oneLiners;
          break;
        }
        if (Array.isArray(parsed)) {
          rawList = parsed;
          break;
        }
      } catch {
        // Continue
      }
    }
  }

  if (!Array.isArray(rawList) || rawList.length === 0) {
    throw new Error('Antigravity CLI did not return structured single-line ideas.');
  }

  return {
    oneLiners: normalizeOneLiners(rawList, existingOneLiners),
    usage,
  };
}

/**
 * Analyze live competitor signals & revenue potential for a specific Idea via Antigravity CLI (`agy`).
 */
export async function researchCompetitorsWithAntigravityCli({
  idea,
  competitorSnippets = [],
  signal,
} = {}) {
  const promptInstruction = [
    `Do NOT run shell commands or inspect workspace files; analyze ONLY the context below.`,
    buildCompetitorResearchPrompt({ idea, competitorSnippets }),
  ].join('\n');

  const { envelope, usage } = await runAgyPrompt({
    promptInstruction,
    schemaPath: COMPETITORS_SCHEMA_PATH,
    signal,
  });

  let parsed = envelope?.structured_output;
  if ((!parsed || !('ourAdvantageSummary' in parsed)) && typeof envelope?.response === 'string') {
    const cleaned = envelope.response.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    const lines = cleaned.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).reverse();
    for (const line of lines) {
      try {
        const candidate = JSON.parse(line);
        if (candidate && typeof candidate === 'object' && 'ourAdvantageSummary' in candidate) {
          parsed = candidate;
          break;
        }
      } catch {
        // Try next line
      }
    }
    if (!parsed) {
      const match = cleaned.match(/\{[\s\S]*\}/);
      if (match) {
        try {
          parsed = JSON.parse(match[0]);
        } catch {
          parsed = null;
        }
      }
    }
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Antigravity CLI did not return structured competitor analysis.');
  }

  return {
    similarProducts: normalizeSimilarProducts(parsed.similarProducts),
    ourAdvantageSummary: String(parsed.ourAdvantageSummary || '').trim(),
    revenuePotential: String(parsed.revenuePotential || '').trim(),
    usage,
  };
}
