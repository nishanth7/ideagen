import { execFile, execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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
import { createAbortError } from './webFetchUtils.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_PATH = path.resolve(__dirname, '../schemas/ideas.schema.json');
const NICHE_SCHEMA_PATH = path.resolve(__dirname, '../schemas/nicheSuggestion.schema.json');
const ONE_LINERS_SCHEMA_PATH = path.resolve(__dirname, '../schemas/oneLiners.schema.json');
const COMPETITORS_SCHEMA_PATH = path.resolve(__dirname, '../schemas/competitors.schema.json');
const VERIFICATION_SCHEMA_PATH = path.resolve(__dirname, '../schemas/verification.schema.json');
const EVIDENCE_QUERIES_SCHEMA_PATH = path.resolve(__dirname, '../schemas/evidenceQueries.schema.json');
const EVIDENCE_MATCHES_SCHEMA_PATH = path.resolve(__dirname, '../schemas/evidenceMatches.schema.json');

const NO_TOOLS_PREAMBLE = 'Do NOT run shell commands or inspect workspace files; analyze ONLY the content below.';

function getAgyTimeoutMs() {
  const raw = Number(process.env.AGY_TIMEOUT_MS);
  return Number.isFinite(raw) && raw > 0 ? raw : 180_000;
}

// ---------------------------------------------------------------------------
// Binary lookup is cached: it shells out to `where`/`which`, which blocks the
// event loop, and it is consulted on nearly every API request.
// ---------------------------------------------------------------------------
const BINARY_CACHE_TTL_MS = 5 * 60 * 1000;
let cachedBinary = { value: undefined, at: 0, configured: undefined };

function lookupAgyBinaryUncached() {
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
    : [path.join(home, '.local', 'bin', 'agy'), '/usr/local/bin/agy', '/opt/homebrew/bin/agy'];

  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return null;
}

/**
 * Locate the Antigravity CLI (`agy`) binary on PATH or common install locations (cached).
 * @returns {string | null}
 */
export function resolveAgyBinary() {
  const configured = process.env.AGY_CLI_PATH?.trim() || '';
  const fresh =
    cachedBinary.value !== undefined &&
    cachedBinary.configured === configured &&
    Date.now() - cachedBinary.at < BINARY_CACHE_TTL_MS;
  if (fresh) return cachedBinary.value;

  const value = lookupAgyBinaryUncached();
  cachedBinary = { value, at: Date.now(), configured };
  return value;
}

export function resetAgyBinaryCache() {
  cachedBinary = { value: undefined, at: 0, configured: undefined };
  cachedAutoModel = undefined;
}

function stripFences(text) {
  return String(text || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

/**
 * Pull a structured value out of an `agy --output-format json` envelope.
 * Tries `structured_output` first, then newline-delimited JSON in `response`
 * (last line first), then the outermost JSON object/array in the text.
 * @param {object} envelope
 * @param {(candidate: any) => any} pick returns the wanted value or null/undefined
 */
export function extractStructuredFromCliPayload(envelope, pick) {
  const fromStructured = pick(envelope?.structured_output);
  if (fromStructured != null) return fromStructured;

  const text = stripFences(typeof envelope?.response === 'string' ? envelope.response : '');
  if (!text) return null;

  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .reverse();
  for (const line of lines) {
    try {
      const value = pick(JSON.parse(line));
      if (value != null) return value;
    } catch {
      // Try next line
    }
  }

  try {
    const value = pick(JSON.parse(text));
    if (value != null) return value;
  } catch {
    // fall through
  }

  const objMatch = text.match(/\{[\s\S]*\}/);
  const arrMatch = text.match(/\[[\s\S]*\]/);
  for (const match of [objMatch, arrMatch]) {
    if (!match) continue;
    try {
      const value = pick(JSON.parse(match[0]));
      if (value != null) return value;
    } catch {
      // try next
    }
  }
  return null;
}

const pickArrayOrKey = (key) => (candidate) => {
  if (Array.isArray(candidate)) return candidate;
  if (candidate && Array.isArray(candidate[key])) return candidate[key];
  return null;
};

export function extractIdeasFromCliPayload(payload) {
  return extractStructuredFromCliPayload(payload, pickArrayOrKey('ideas'));
}

let cachedAutoModel = undefined;

function resolveAgyModel(agyBin) {
  const configured = process.env.AGY_MODEL?.trim();
  if (configured) return Promise.resolve(configured);
  if (cachedAutoModel !== undefined) return Promise.resolve(cachedAutoModel);

  // Async so `agy models` never blocks the event loop.
  return new Promise((resolve) => {
    execFile(agyBin, ['models'], { encoding: 'utf8', timeout: 8000, windowsHide: true }, (err, stdout) => {
      if (err) {
        cachedAutoModel = null;
        resolve(null);
        return;
      }
      const ids = String(stdout || '')
        .split(/\r?\n/)
        .map((line) => line.trim().split(/\s+/)[0])
        .filter(Boolean);
      const preferredOrder = [
        'gemini-3.8-flash-low',
        'gemini-3.8-flash-medium',
        'gemini-4-hydrogen-low',
        'gemini-4-hydrogen-medium',
      ];
      cachedAutoModel = preferredOrder.find((c) => ids.includes(c)) || ids[0] || null;
      resolve(cachedAutoModel);
    });
  });
}

function killProcessTree(child) {
  if (!child || child.exitCode !== null) return;
  try {
    if (process.platform === 'win32' && child.pid) {
      // `agy` may spawn helpers; /T kills the whole tree.
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    } else {
      child.kill('SIGKILL');
    }
  } catch {
    // Ignore kill failures
  }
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

  const agyModel = await resolveAgyModel(agyBin);
  const args = [
    '-p',
    `${NO_TOOLS_PREAMBLE}\n${promptInstruction}`,
    '--output-format',
    'json',
    '--json-schema',
    schemaPath,
    '--disable-slash-commands',
  ];
  if (agyModel) {
    args.push('--model', agyModel);
  }

  const timeoutMs = getAgyTimeoutMs();

  const envelope = await new Promise((resolve, reject) => {
    const child = spawn(agyBin, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    let stdout = '';
    let stderr = '';
    let settled = false;

    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      fn(value);
    };

    const onAbort = () => {
      killProcessTree(child);
      finish(reject, createAbortError());
    };

    // Hard timeout: a hung CLI must never block the scan or Auto-Radar forever.
    const timer = setTimeout(() => {
      killProcessTree(child);
      const error = new Error(
        `Antigravity CLI timed out after ${Math.round(timeoutMs / 1000)}s (set AGY_TIMEOUT_MS to change).`
      );
      error.name = 'TimeoutError';
      error.statusCode = 504;
      finish(reject, error);
    }, timeoutMs);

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
      finish(reject, new Error(`Failed to launch Antigravity CLI (${agyBin}): ${err.message}`));
    });

    child.on('close', (code) => {
      const trimmed = stdout.trim();
      if (!trimmed) {
        const error = new Error(stderr.trim() || `Antigravity CLI exited with code ${code} and no output.`);
        error.statusCode = 502;
        finish(reject, error);
        return;
      }

      try {
        const parsed = JSON.parse(trimmed);
        if (parsed.status && parsed.status !== 'SUCCESS') {
          const error = new Error(parsed.error || `Antigravity CLI returned status ${parsed.status}.`);
          error.statusCode = 502;
          finish(reject, error);
          return;
        }
        finish(resolve, parsed);
      } catch {
        const error = new Error(
          stderr.trim() || `Unexpected non-JSON output from Antigravity CLI: ${trimmed.slice(0, 200)}`
        );
        error.statusCode = 502;
        finish(reject, error);
      }
    });
  });

  const usageObj = envelope?.usage || {};
  const promptTokens = Number(usageObj.input_tokens) || 0;
  const outputTokens = Number(usageObj.output_tokens) || 0;
  const thoughtsTokens = Number(usageObj.thinking_tokens) || 0;
  const totalTokens = Number(usageObj.total_tokens) || promptTokens + outputTokens + thoughtsTokens;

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
 * Extract Micro-SaaS opportunities using Antigravity CLI (`agy`) in headless print mode.
 */
export async function extractIdeasWithAntigravityCli(niche, snippets, options = {}) {
  const {
    signal,
    existingIdeas = [],
    industry = '',
    researchDepth = 'deep',
    preferenceGuidance = '',
    searchEngine = 'free',
  } = options;

  const { envelope, usage } = await runAgyPrompt({
    promptInstruction: buildIdeaExtractionPrompt({
      niche,
      snippets,
      existingIdeas,
      researchDepth,
      preferenceGuidance,
      searchEngine,
    }),
    schemaPath: SCHEMA_PATH,
    signal,
  });

  const rawIdeas = extractIdeasFromCliPayload(envelope);
  if (!Array.isArray(rawIdeas)) {
    const error = new Error('Antigravity CLI did not return structured Micro-SaaS ideas.');
    error.statusCode = 502;
    throw error;
  }

  if (rawIdeas.length === 0) {
    return { ideas: [], rejectedNoEvidence: 0, usage };
  }

  const { ideas, rejectedNoEvidence } = normalizeExtractedIdeas(rawIdeas, niche, snippets, industry, {
    researchDepth,
  });
  return { ideas, rejectedNoEvidence, usage };
}

/**
 * Use Antigravity CLI (`agy`) to suggest a fresh, high-potential niche.
 */
export async function suggestNicheWithAntigravityCli(options = {}) {
  const { envelope, usage } = await runAgyPrompt({
    promptInstruction: buildNicheSuggestionPrompt(options),
    schemaPath: NICHE_SCHEMA_PATH,
    signal: options.signal,
  });

  const parsed = extractStructuredFromCliPayload(envelope, (c) =>
    c && typeof c === 'object' && !Array.isArray(c) && c.niche ? c : null
  );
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
 * Distill vault ideas into crisp single-line Micro-SaaS pitches via Antigravity CLI (`agy`).
 */
export async function distillOneLinerIdeasWithAntigravityCli({
  ideas = [],
  existingOneLiners = [],
  focus = '',
  preferenceGuidance = '',
  signal,
} = {}) {
  const { envelope, usage } = await runAgyPrompt({
    promptInstruction: buildOneLinerPrompt({ ideas, existingOneLiners, focus, preferenceGuidance }),
    schemaPath: ONE_LINERS_SCHEMA_PATH,
    signal,
  });

  const rawList = extractStructuredFromCliPayload(envelope, pickArrayOrKey('oneLiners'));
  if (!Array.isArray(rawList) || rawList.length === 0) {
    throw new Error('Antigravity CLI did not return structured single-line ideas.');
  }

  return { oneLiners: normalizeOneLiners(rawList, existingOneLiners), usage };
}

/**
 * Analyze live competitor signals for a specific Idea via Antigravity CLI (`agy`).
 */
export async function researchCompetitorsWithAntigravityCli({ idea, competitorSnippets = [], signal } = {}) {
  const { envelope, usage } = await runAgyPrompt({
    promptInstruction: buildCompetitorResearchPrompt({ idea, competitorSnippets }),
    schemaPath: COMPETITORS_SCHEMA_PATH,
    signal,
  });

  const parsed = extractStructuredFromCliPayload(envelope, (c) =>
    c && typeof c === 'object' && !Array.isArray(c) && 'ourAdvantageSummary' in c ? c : null
  );
  if (!parsed) {
    throw new Error('Antigravity CLI did not return structured competitor analysis.');
  }

  return {
    similarProducts: normalizeSimilarProducts(parsed.similarProducts),
    ourAdvantageSummary: String(parsed.ourAdvantageSummary || '').trim(),
    revenuePotential: String(parsed.revenuePotential || '').trim(),
    usage,
  };
}

/**
 * Second-pass evidence judge via Antigravity CLI (`agy`).
 */
export async function verifyIdeasWithAntigravityCli({ ideas = [], sourceSnippets = [], signal } = {}) {
  if (ideas.length === 0) return { verdicts: [], usage: null };
  const { envelope, usage } = await runAgyPrompt({
    promptInstruction: buildIdeaVerificationPrompt({ ideas, sourceSnippets }),
    schemaPath: VERIFICATION_SCHEMA_PATH,
    signal,
  });

  const rawList = extractStructuredFromCliPayload(envelope, pickArrayOrKey('verdicts'));
  if (!Array.isArray(rawList)) {
    throw new Error('Antigravity CLI did not return evidence verdicts.');
  }
  return { verdicts: normalizeVerificationVerdicts(rawList, ideas.length), usage };
}

/** Search phrases and subreddits for finding more posts about an idea's problem. */
export async function planEvidenceSearchWithAntigravityCli({ idea, signal } = {}) {
  const { envelope, usage } = await runAgyPrompt({
    promptInstruction: buildEvidenceQueriesPrompt({ idea }),
    schemaPath: EVIDENCE_QUERIES_SCHEMA_PATH,
    signal,
  });
  const parsed = extractStructuredFromCliPayload(envelope, (c) => (Array.isArray(c?.queries) ? c : null));
  if (!parsed) throw new Error('Antigravity CLI did not return search phrases.');
  return { ...normalizeEvidenceQueries(parsed), usage };
}

/** Which of the found posts show the same problem as the idea. */
export async function matchEvidenceWithAntigravityCli({ idea, candidates = [], signal } = {}) {
  const { envelope, usage } = await runAgyPrompt({
    promptInstruction: buildEvidenceMatchPrompt({ idea, candidates }),
    schemaPath: EVIDENCE_MATCHES_SCHEMA_PATH,
    signal,
  });
  const rawList = extractStructuredFromCliPayload(envelope, pickArrayOrKey('matches'));
  if (!Array.isArray(rawList)) throw new Error('Antigravity CLI did not return evidence matches.');
  return { matches: normalizeEvidenceMatches(rawList, candidates), usage };
}
