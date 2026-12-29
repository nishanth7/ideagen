import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { finalizeExtractedIdeas } from '../services/ideaPipelineService.js';
import {
  buildRuleBasedCompetitors,
  extractIdeasWithoutAi,
  pickRuleBasedNiche,
} from '../services/ruleBasedExtractor.js';

describe('ruleBasedExtractor (No-AI Auto-Radar)', () => {
  it('picks unused seed topics deterministically without AI', () => {
    const pick = pickRuleBasedNiche({
      vertical: { industry: 'Bookkeeping', seedTopics: ['receipt chasing', 'bank matching'] },
      recentAutoNiches: ['receipt chasing'],
      existingIdeas: [],
    });
    assert.equal(pick.niche, 'bank matching');
    assert.match(pick.rationale, /0 AI tokens/);
  });

  it('extracts grounded business workflow ideas with spend proof and tools (0 LLM calls)', () => {
    const snippets = [
      {
        title: 'Spending hours every week chasing client receipts manually in Excel',
        url: 'https://www.reddit.com/r/Bookkeeping/comments/101/chasing_receipts/',
        content:
          'We spend 6 hours a week chasing small business clients for receipts by email and updating QuickBooks and Excel. Is there a simpler portal?',
        platform: 'Reddit',
        postedAt: new Date().toISOString(),
        engagement: { score: 45, comments: 18 },
      },
      {
        title: 'Looking for simple receipt upload reminder for bookkeeping clients',
        url: 'https://news.ycombinator.com/item?id=555',
        content:
          'Currently paying a virtual assistant $300/month just to chase overdue receipts and reminders for Xero.',
        platform: 'Hacker News',
        postedAt: new Date().toISOString(),
        engagement: { score: 22, comments: 7 },
      },
      {
        title: '[App Store 1★] App crashes',
        url: 'https://apps.apple.com/us/app/test/id12345',
        content: 'It crashes when opening.',
        platform: 'App Store',
      },
    ];

    const { ideas, rejectedNoEvidence } = extractIdeasWithoutAi('receipt chasing', snippets, {
      industry: 'Bookkeeping & Small Finance',
    });

    assert.equal(rejectedNoEvidence, 0);
    assert.ok(ideas.length >= 1);
    const first = ideas[0];
    assert.ok(first.sourceUrls.every((u) => !u.includes('apps.apple.com')));
    assert.ok(first.incumbentTools.includes('QuickBooks') || first.incumbentTools.includes('Xero'));
    assert.ok(first.paymentEvidence.length > 0);
    assert.equal(first.buyerType, null);
    assert.equal(first.revenuePotential, '');
    assert.equal(first.verification.status, 'unchecked');
    assert.equal(first.verification.sellable, null);
    assert.match(first.verification.reason, /No-AI/i);
  });

  it('derives verified similarProducts from App Store, WordPress, and GitHub live signals', () => {
    const products = buildRuleBasedCompetitors(
      [
        {
          source: 'App Store',
          name: 'ReceiptSnap',
          url: 'https://apps.apple.com/us/app/receiptsnap/id999',
          summary: 'App Store (Acme) | Price: $19.99 | Rating: 3.4★ (420 reviews) | Mobile scanner',
        },
        {
          source: 'WordPress Plugins',
          name: 'WP Invoice Helper',
          url: 'https://wordpress.org/plugins/wp-invoice-helper/',
          summary: 'WordPress Plugin | Active installs: 10,000+ | Rating: 3.8★ (45 reviews, 12 unresolved) | Helper',
        },
      ],
      'receipt chasing'
    );
    assert.equal(products.length, 2);
    assert.equal(products[0].name, 'ReceiptSnap');
    assert.equal(products[0].verification, 'live-signal');
    assert.equal(products[1].name, 'WP Invoice Helper');
    assert.match(products[1].estimatedRevenue, /10,000\+/);
  });

  it('finalizes No-AI ideas via quality + sellability + lexical dedupe without calling AI', async () => {
    const { ideas, stats, usage } = await finalizeExtractedIdeas({
      ideas: [
        {
          problemSummary: 'Bookkeepers spend 6 hours weekly chasing receipts by email',
          targetCustomer: 'Small bookkeeping firms',
          proposedMicroSaaS: 'Automated client receipt portal & SMS reminder tool',
          monetizationModel: '$29/mo',
          problemType: 'workflow_gap',
          buyerType: 'business',
          willingnessToPayScore: 7,
          paymentEvidence: 'spend 6 hours weekly chasing receipts',
          validationScorecard: { soloBuildability: 8, totalScore: 34 },
          sourceUrls: ['https://www.reddit.com/r/Bookkeeping/comments/101/chasing_receipts/'],
        },
      ],
      existingIdeas: [],
      useAi: false,
    });
    assert.equal(usage, null);
    assert.equal(stats.verification, 'skipped');
    assert.equal(stats.semanticDedupe, false);
    assert.equal(ideas.length, 1);
  });
});
