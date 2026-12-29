import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  blendTotalScore,
  buildIdeaExtractionPrompt,
  buildIdeaVerificationPrompt,
  canonicalUrl,
  computeEvidenceScore,
  filterToolsMentionedInEvidence,
  normalizeExtractedIdeas,
  normalizeVerificationVerdicts,
} from '../services/ideaNormalizer.js';

const NOW = Date.parse('2026-12-01T00:00:00Z');
const daysAgo = (n) => new Date(NOW - n * 86400000).toISOString();

const snippets = [
  {
    title: 'Chasing clients for receipts every month',
    url: 'https://www.reddit.com/r/Bookkeeping/comments/abc/chasing_receipts/',
    content: 'I spend 5 hours a week manually chasing receipts by email. Spreadsheet is a nightmare. Is there a tool?',
    platform: 'Reddit',
    postedAt: daysAgo(20),
    engagement: { score: 120, comments: 45 },
  },
  {
    title: 'Receipt collection workflow',
    url: 'https://news.ycombinator.com/item?id=42',
    content: 'We use Dext but it is too expensive for small firms; we switched from it to google sheets.',
    platform: 'Hacker News',
    postedAt: daysAgo(90),
    engagement: { score: 30, comments: 12 },
  },
  {
    title: 'Old thread',
    url: 'https://softwarerecs.stackexchange.com/questions/1',
    content: 'Looking for a receipt reminder app.',
    platform: 'SoftwareRecs SE',
    postedAt: daysAgo(900),
    engagement: { score: 1, comments: 0 },
  },
];

const rawIdea = (overrides = {}) => ({
  problemSummary: 'Bookkeepers manually chase clients for receipts by email every month.',
  targetCustomer: 'Small bookkeeping firms',
  proposedMicroSaaS: 'A receipt request portal with automatic SMS/email reminders.',
  monetizationModel: '$29/mo',
  incumbentTools: ['Dext', 'Google Sheets', 'QuickBooks Magic AI'],
  ourAdvantageSummary: 'Cheaper and focused.',
  revenuePotential: '100 x $29',
  painFrequency: 8,
  workaroundProof: 8,
  competitorWeakness: 6,
  willingnessToPayScore: 7,
  soloBuildability: 8,
  sourceUrls: ['https://reddit.com/r/Bookkeeping/comments/abc/chasing_receipts'],
  problemType: 'workflow_gap',
  buyerType: 'business',
  paymentEvidence: 'I spend 5 hours a week manually chasing receipts by email.',
  ...overrides,
});

describe('canonicalUrl', () => {
  it('ignores www, trailing slash, and protocol differences', () => {
    assert.equal(
      canonicalUrl('https://www.reddit.com/r/x/comments/1/'),
      canonicalUrl('http://reddit.com/r/x/comments/1')
    );
  });

  it('keeps fragments so per-review App Store URLs stay distinct', () => {
    assert.notEqual(
      canonicalUrl('https://apps.apple.com/app/id1#review-1'),
      canonicalUrl('https://apps.apple.com/app/id1#review-2')
    );
  });
});

describe('normalizeExtractedIdeas', () => {
  it('rejects ideas whose citations do not exist in the evidence (no fake fallback)', () => {
    const { ideas, rejectedNoEvidence } = normalizeExtractedIdeas(
      [rawIdea({ sourceUrls: ['https://made-up.example.com/post'] })],
      'receipt chasing',
      snippets,
      '',
      { now: NOW }
    );
    assert.equal(ideas.length, 0);
    assert.equal(rejectedNoEvidence, 1);
  });

  it('accepts citations that differ only cosmetically and attaches real quotes', () => {
    const { ideas } = normalizeExtractedIdeas([rawIdea()], 'receipt chasing', snippets, '', { now: NOW });
    assert.equal(ideas.length, 1);
    assert.equal(ideas[0].sourceUrls[0], snippets[0].url);
    assert.match(ideas[0].evidenceQuotes[0].quote, /chasing receipts/);
    assert.deepEqual(ideas[0].similarProducts, []);
    assert.equal(ideas[0].verification.status, 'unchecked');
  });

  it('drops incumbent tools that are not named in any snippet', () => {
    const { ideas } = normalizeExtractedIdeas([rawIdea()], 'receipt chasing', snippets, '', { now: NOW });
    assert.deepEqual(ideas[0].incumbentTools, ['Dext', 'Google Sheets']);
  });

  it('blends model and measured evidence scores into the 50-point total', () => {
    const { ideas } = normalizeExtractedIdeas([rawIdea()], 'receipt chasing', snippets, '', { now: NOW });
    const sc = ideas[0].validationScorecard;
    assert.equal(sc.modelScore, 37);
    assert.ok(sc.evidenceScore >= 1 && sc.evidenceScore <= 10);
    assert.equal(sc.totalScore, blendTotalScore(sc.modelScore, sc.evidenceScore));
  });

  it('clamps out-of-range model scores and preserves firstCustomerChannel', () => {
    const { ideas } = normalizeExtractedIdeas(
      [rawIdea({ painFrequency: 99, soloBuildability: -3, firstCustomerChannel: '  r/Bookkeeping  ' })],
      'receipt chasing',
      snippets,
      '',
      { now: NOW }
    );
    assert.equal(ideas[0].validationScorecard.painFrequency, 10);
    assert.equal(ideas[0].validationScorecard.soloBuildability, 1);
    assert.equal(ideas[0].firstCustomerChannel, 'r/Bookkeeping');
  });
});

describe('computeEvidenceScore', () => {
  it('rewards more independent, recent, engaged sources', () => {
    const weak = computeEvidenceScore([snippets[2]], NOW);
    const strong = computeEvidenceScore(snippets, NOW);
    assert.ok(strong > weak, `expected ${strong} > ${weak}`);
    assert.ok(strong <= 10 && weak >= 1);
  });

  it('returns the minimum for no evidence', () => {
    assert.equal(computeEvidenceScore([], NOW), 1);
  });
});

describe('blendTotalScore', () => {
  it('stays within 5..50', () => {
    assert.equal(blendTotalScore(50, 10), 50);
    assert.equal(blendTotalScore(5, 1), 5);
  });
});

describe('filterToolsMentionedInEvidence', () => {
  it('always allows generic workarounds', () => {
    assert.deepEqual(filterToolsMentionedInEvidence(['Spreadsheets', 'Excel', 'Ghost CRM'], snippets), [
      'Spreadsheets',
      'Excel',
    ]);
  });
});

describe('normalizeVerificationVerdicts', () => {
  it('maps verdicts by index and ignores junk', () => {
    const verdicts = normalizeVerificationVerdicts(
      [
        { index: 1, supported: false, confidence: 9, reason: 'Off-topic' },
        { index: 7, supported: true, confidence: 9, reason: 'out of range' },
        { index: 0, supported: 'yes', confidence: 9, reason: 'bad type' },
      ],
      2
    );
    assert.equal(verdicts[0], null);
    assert.deepEqual(verdicts[1], {
      supported: false,
      confidence: 9,
      reason: 'Off-topic',
      sellable: true,
      sellableReason: '',
      audienceReach: null,
    });
  });
});

describe('buildIdeaVerificationPrompt', () => {
  it('uses full sourceSnippets context (including top replies) when available', () => {
    const longSnippet = {
      ...snippets[0],
      content: `${'x'.repeat(450)} | Top replies: We pay $49/mo and still miss receipts.`,
    };
    const prompt = buildIdeaVerificationPrompt({
      ideas: [
        {
          targetCustomer: 'Bookkeepers',
          problemSummary: 'Chasing receipts',
          proposedMicroSaaS: 'Portal',
          monetizationModel: '$29/mo',
          evidenceQuotes: [{ url: longSnippet.url, quote: 'short truncated quote' }],
        },
      ],
      sourceSnippets: [longSnippet],
    });
    assert.match(prompt, /Top replies: We pay \$49\/mo/);
  });
});

describe('buildIdeaExtractionPrompt', () => {
  it('includes dates, engagement, and exact URLs for every snippet', () => {
    const prompt = buildIdeaExtractionPrompt({ niche: 'receipt chasing', snippets });
    for (const s of snippets) assert.ok(prompt.includes(`URL: ${s.url}`));
    assert.match(prompt, /120 upvotes, 45 replies/);
    assert.match(prompt, /\d{4}-\d{2}-\d{2}/);
  });
});
