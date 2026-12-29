#!/usr/bin/env node
/**
 * Quality evaluation harness for the idea pipeline.
 *
 *   npm run eval -- export --niche "receipt chasing"      # save stored search results as a fixture (needs MongoDB)
 *   npm run eval -- export --all --min 10                 # export every niche with >= 10 stored snippets
 *   npm run eval -- run [--provider auto|gemini|antigravity-cli] [--no-verify] [--only <name>]
 *
 * `run` re-runs extraction (+ evidence verification) on each fixture WITHOUT writing
 * to MongoDB and reports metrics you can compare across prompt/model changes:
 *   - citation validity  (share of raw ideas whose citations exist in the evidence)
 *   - verification pass  (share of cited ideas the judge confirmed)
 *   - avg evidence score, avg sources per idea, intra-batch duplicates, tokens
 * Reports are saved to eval/reports/<timestamp>.json.
 */
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { extractIdeasWithProvider, verifyIdeasWithProvider } from '../services/aiProviderService.js';
import { filterDuplicateIdeas } from '../services/ideaDedupeService.js';
import { applyVerificationVerdicts, combineUsage } from '../services/ideaPipelineService.js';
import { inferPlatformFromUrl } from '../services/webFetchUtils.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const FIXTURE_DIR = path.join(ROOT, 'eval', 'fixtures');
const REPORT_DIR = path.join(ROOT, 'eval', 'reports');

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const flags = {};
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (!arg.startsWith('--')) continue;
    const key = arg.slice(2);
    const next = rest[i + 1];
    if (next && !next.startsWith('--')) {
      flags[key] = next;
      i += 1;
    } else {
      flags[key] = true;
    }
  }
  return { command, flags };
}

function slugify(text) {
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
}

async function exportFixtures(flags) {
  const { TavilyResult } = await import('../models/TavilyResult.js');
  await mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/painpoint-radar');
  fs.mkdirSync(FIXTURE_DIR, { recursive: true });

  let niches = [];
  if (typeof flags.niche === 'string') {
    niches = [flags.niche];
  } else if (flags.all) {
    const min = Number(flags.min) || 10;
    const grouped = await TavilyResult.aggregate([
      { $group: { _id: '$niche', count: { $sum: 1 } } },
      { $match: { count: { $gte: min } } },
      { $sort: { count: -1 } },
      { $limit: 50 },
    ]);
    niches = grouped.map((g) => g._id);
  } else {
    throw new Error('Pass --niche "<niche>" or --all');
  }

  for (const niche of niches) {
    const docs = await TavilyResult.find({ niche }).sort({ createdAt: -1 }).limit(32).lean();
    if (docs.length === 0) {
      console.warn(`No stored search results for "${niche}"`);
      continue;
    }
    const fixture = {
      niche,
      exportedAt: new Date().toISOString(),
      snippets: docs.map((d) => ({
        title: d.title,
        url: d.url,
        content: d.content,
        query: d.query,
        platform: inferPlatformFromUrl(d.url, d.query),
        postedAt: null,
        engagement: null,
      })),
    };
    const file = path.join(FIXTURE_DIR, `${slugify(niche)}.json`);
    fs.writeFileSync(file, JSON.stringify(fixture, null, 2));
    console.log(`Saved ${docs.length} snippets → ${path.relative(ROOT, file)}`);
  }

  await mongoose.disconnect();
}

const avg = (nums) => (nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0);
const pct = (num, den) => (den ? `${Math.round((num / den) * 100)}%` : 'n/a');

async function runEval(flags) {
  if (!fs.existsSync(FIXTURE_DIR)) {
    throw new Error(`No fixtures in ${FIXTURE_DIR}. Run "npm run eval -- export --all" first.`);
  }
  const files = fs
    .readdirSync(FIXTURE_DIR)
    .filter((f) => f.endsWith('.json'))
    .filter((f) => !flags.only || f.includes(String(flags.only)));
  if (files.length === 0) throw new Error('No matching fixture files.');

  const provider = typeof flags.provider === 'string' ? flags.provider : 'auto';
  const verify = !flags['no-verify'];
  const rows = [];

  for (const file of files) {
    const fixture = JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, file), 'utf8'));
    const started = Date.now();
    try {
      const extraction = await extractIdeasWithProvider(fixture.niche, fixture.snippets, {
        provider,
        researchDepth: 'deep',
        existingIdeas: [],
      });
      const rawCount = extraction.ideas.length + (extraction.rejectedNoEvidence || 0);
      const { uniqueIdeas, skippedCount } = filterDuplicateIdeas(extraction.ideas, []);

      let verified = uniqueIdeas;
      let unsupported = 0;
      let verifyUsage = null;
      if (verify && uniqueIdeas.length > 0) {
        const v = await verifyIdeasWithProvider({
          ideas: uniqueIdeas,
          sourceSnippets: fixture.snippets,
          provider,
        });
        verifyUsage = v.usage;
        const applied = applyVerificationVerdicts(uniqueIdeas, v.verdicts);
        verified = applied.ideas;
        unsupported = applied.rejected;
      }

      const usage = combineUsage(extraction.usage, verifyUsage);
      rows.push({
        fixture: file,
        niche: fixture.niche,
        snippets: fixture.snippets.length,
        rawIdeas: rawCount,
        citedIdeas: extraction.ideas.length,
        citationValidity: pct(extraction.ideas.length, rawCount),
        intraBatchDuplicates: skippedCount,
        verifiedIdeas: verified.length,
        verificationPass: verify ? pct(verified.length, uniqueIdeas.length) : 'skipped',
        unsupported,
        avgEvidenceScore: Number(avg(extraction.ideas.map((i) => i.validationScorecard.evidenceScore)).toFixed(1)),
        avgSourcesPerIdea: Number(avg(extraction.ideas.map((i) => i.sourceUrls.length)).toFixed(1)),
        avgTotalScore: Number(avg(verified.map((i) => i.validationScorecard.totalScore)).toFixed(1)),
        provider: extraction.usage?.provider,
        fallbackUsed: Boolean(extraction.fallbackUsed),
        totalTokens: usage?.totalTokens || 0,
        seconds: Math.round((Date.now() - started) / 1000),
        ideas: verified.map((i) => ({
          problemSummary: i.problemSummary,
          evidenceScore: i.validationScorecard.evidenceScore,
          reachScore: i.validationScorecard.reachScore,
          totalScore: i.validationScorecard.totalScore,
          audienceReach: i.audienceReach,
          targetCustomer: i.targetCustomer,
          paymentEvidence: i.paymentEvidence,
          sourceUrls: i.sourceUrls,
          verification: i.verification,
        })),
      });
      console.log(`✓ ${file}: ${verified.length}/${rawCount} ideas kept`);
    } catch (err) {
      rows.push({ fixture: file, niche: fixture.niche, error: err?.message || String(err) });
      console.log(`✗ ${file}: ${err?.message || err}`);
    }
  }

  const ok = rows.filter((r) => !r.error);
  const totals = {
    fixtures: rows.length,
    failed: rows.length - ok.length,
    rawIdeas: ok.reduce((s, r) => s + r.rawIdeas, 0),
    citedIdeas: ok.reduce((s, r) => s + r.citedIdeas, 0),
    verifiedIdeas: ok.reduce((s, r) => s + r.verifiedIdeas, 0),
    unsupported: ok.reduce((s, r) => s + r.unsupported, 0),
    intraBatchDuplicates: ok.reduce((s, r) => s + r.intraBatchDuplicates, 0),
    avgEvidenceScore: Number(avg(ok.map((r) => r.avgEvidenceScore)).toFixed(2)),
    totalTokens: ok.reduce((s, r) => s + r.totalTokens, 0),
  };
  totals.citationValidity = pct(totals.citedIdeas, totals.rawIdeas);
  totals.verificationPass = verify
    ? pct(totals.verifiedIdeas, totals.citedIdeas - totals.intraBatchDuplicates)
    : 'skipped';

  console.log('\nPer fixture:');
  console.table(
    rows.map(({ ideas: _i, ...r }) => r),
    [
      'niche',
      'rawIdeas',
      'citationValidity',
      'verificationPass',
      'avgEvidenceScore',
      'avgSourcesPerIdea',
      'totalTokens',
      'error',
    ]
  );
  console.log('Totals:', totals);

  fs.mkdirSync(REPORT_DIR, { recursive: true });
  const reportFile = path.join(REPORT_DIR, `${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(
    reportFile,
    JSON.stringify(
      {
        createdAt: new Date().toISOString(),
        provider,
        verify,
        model: process.env.GEMINI_MODEL || 'gemini-3.8-flash',
        totals,
        rows,
      },
      null,
      2
    )
  );
  console.log(`\nReport saved → ${path.relative(ROOT, reportFile)}`);
}

const { command, flags } = parseArgs(process.argv.slice(2));
const run = command === 'export' ? exportFixtures : command === 'run' ? runEval : null;
if (!run) {
  console.log(
    'Usage:\n  npm run eval -- export --niche "<niche>" | --all [--min 10]\n  npm run eval -- run [--provider auto|gemini|antigravity-cli] [--no-verify] [--only <name>]'
  );
  process.exit(1);
}
run(flags).catch((err) => {
  console.error(err?.message || err);
  process.exit(1);
});
