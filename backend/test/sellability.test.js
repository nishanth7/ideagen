import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { scorePainSignal, selectBalancedSnippets } from '../services/freeSearchService.js';
import { normalizeExtractedIdeas, normalizeVerificationVerdicts } from '../services/ideaNormalizer.js';
import { applyVerificationVerdicts } from '../services/ideaPipelineService.js';
import {
  assessSellability,
  evidenceIsProductReviewOnly,
  evidenceIsSingleProduct,
  filterSellableIdeas,
  hasSpendSignal,
  productKeyFromUrl,
} from '../services/sellabilityService.js';

const RIVERSIDE = 'https://apps.apple.com/us/app/riverside-record-edit-share/id1554443872?uo=4';

describe('productKeyFromUrl', () => {
  it('identifies the product behind reviews, issues and plugin forums', () => {
    assert.equal(productKeyFromUrl(`${RIVERSIDE}#review-1`), 'appstore:id1554443872');
    assert.equal(productKeyFromUrl('https://github.com/Udx/WP-Stateless/issues/840'), 'github:udx/wp-stateless');
    assert.equal(productKeyFromUrl('https://wordpress.org/support/plugin/contact-form-7/'), 'wp:contact-form-7');
    assert.equal(productKeyFromUrl('https://play.google.com/store/apps/details?id=com.acme.app'), 'play:com.acme.app');
  });

  it('returns null for open discussions and bad URLs', () => {
    assert.equal(productKeyFromUrl('https://www.reddit.com/r/smallbusiness/comments/abc/x/'), null);
    assert.equal(productKeyFromUrl('https://news.ycombinator.com/item?id=1'), null);
    assert.equal(productKeyFromUrl('not a url'), null);
  });
});

describe('evidenceIsSingleProduct', () => {
  it('flags ideas whose every citation is about the same product', () => {
    assert.equal(evidenceIsSingleProduct([`${RIVERSIDE}#review-1`, `${RIVERSIDE}#review-2`]), true);
  });

  it('accepts mixed products or any open discussion', () => {
    assert.equal(
      evidenceIsSingleProduct([`${RIVERSIDE}#review-1`, 'https://apps.apple.com/us/app/zencastr/id1520000000']),
      false
    );
    assert.equal(evidenceIsSingleProduct([`${RIVERSIDE}#review-1`, 'https://news.ycombinator.com/item?id=1']), false);
    assert.equal(evidenceIsSingleProduct([]), false);
  });
});

describe('assessSellability', () => {
  const good = {
    problemType: 'workflow_gap',
    buyerType: 'business',
    sourceUrls: ['https://www.reddit.com/r/x/comments/1/a/'],
  };

  it('keeps a business workflow gap', () => {
    assert.equal(assessSellability(good).sellable, true);
  });

  it('rejects vendor bugs, consumer gripes, hobbyists, single-product and review-only evidence', () => {
    assert.equal(assessSellability({ ...good, problemType: 'vendor_bug' }).sellable, false);
    assert.equal(assessSellability({ ...good, problemType: 'consumer_annoyance' }).sellable, false);
    assert.equal(assessSellability({ ...good, buyerType: 'hobbyist' }).sellable, false);
    assert.equal(assessSellability({ ...good, sourceUrls: [`${RIVERSIDE}#a`, `${RIVERSIDE}#b`] }).sellable, false);
    assert.equal(
      assessSellability({
        ...good,
        sourceUrls: [`${RIVERSIDE}#a`, 'https://apps.apple.com/us/app/zencastr/id1520000000'],
      }).sellable,
      false
    );
    assert.equal(evidenceIsProductReviewOnly([`${RIVERSIDE}#a`, 'https://news.ycombinator.com/item?id=1']), false);
  });

  it('does not reject older ideas that lack the classification', () => {
    assert.equal(assessSellability({ sourceUrls: ['https://news.ycombinator.com/item?id=1'] }).sellable, true);
  });

  it('filters a batch and reports why', () => {
    const { ideas, rejected, reasons } = filterSellableIdeas([good, { ...good, problemType: 'vendor_bug' }]);
    assert.equal(ideas.length, 1);
    assert.equal(rejected, 1);
    assert.match(reasons[0], /vendor/);
  });
});

describe('normalizeExtractedIdeas sellability fields', () => {
  const snippets = [
    {
      url: 'https://www.reddit.com/r/x/comments/1/a/',
      title: 'Paying for reminders',
      content: 'My agency pays a VA $400/mo and pays $99/mo for a tool just to chase clients.',
      platform: 'Reddit',
    },
  ];
  const raw = (extra) => [
    { problemSummary: 'p', proposedMicroSaaS: 'm', willingnessToPayScore: 9, sourceUrls: [snippets[0].url], ...extra },
  ];

  it('keeps valid classifications and drops unknown values', () => {
    const { ideas } = normalizeExtractedIdeas(
      raw({ problemType: 'Workflow_Gap', buyerType: 'alien', paymentEvidence: ' pays a VA $400/mo ' }),
      'n',
      snippets
    );
    assert.equal(ideas[0].problemType, 'workflow_gap');
    assert.equal(ideas[0].buyerType, null);
    assert.equal(ideas[0].paymentEvidence, 'pays a VA $400/mo');
  });

  it('caps willingness to pay at 5 without proof of spending', () => {
    const without = normalizeExtractedIdeas(raw({ paymentEvidence: '' }), 'n', snippets).ideas[0];
    const withProof = normalizeExtractedIdeas(raw({ paymentEvidence: 'pays $99/mo' }), 'n', snippets).ideas[0];
    assert.equal(without.willingnessToPayScore, 5);
    assert.equal(withProof.willingnessToPayScore, 9);
  });
});

describe('sellable verdicts from the judge', () => {
  it('normalizes a missing sellable flag to true', () => {
    const [v] = normalizeVerificationVerdicts([{ index: 0, supported: true, confidence: 7, reason: 'ok' }], 1);
    assert.equal(v.sellable, true);
  });

  it('drops supported-but-unsellable ideas and counts them separately', () => {
    const idea = { problemSummary: 'a', proposedMicroSaaS: 'b', sourceUrls: [] };
    const { ideas, rejected, notSellable } = applyVerificationVerdicts(
      [idea, idea],
      [
        { supported: true, confidence: 8, reason: 'ok', sellable: false, sellableReason: 'vendor bug' },
        { supported: true, confidence: 8, reason: 'ok', sellable: true, sellableReason: 'agencies pay' },
      ]
    );
    assert.equal(rejected, 0);
    assert.equal(notSellable, 1);
    assert.equal(ideas.length, 1);
    assert.equal(ideas[0].verification.sellableReason, 'agencies pay');
  });
});

describe('search ranking for paying buyers', () => {
  it('ranks a business owner above the same complaint from an individual', () => {
    const personal = scorePainSignal('I do this manually in a spreadsheet and it is tedious.');
    const business = scorePainSignal(
      'I do this manually in a spreadsheet for my clients and it is tedious; my team loses billable hours.'
    );
    assert.ok(business > personal);
  });

  it('keeps app reviews to a minority of the selected snippets', () => {
    const items = [
      ...Array.from({ length: 20 }, (_, i) => ({
        url: `https://apps.apple.com/us/app/x/id1#r${i}`,
        platform: 'App Store',
        painScore: 50 - i,
      })),
      ...Array.from({ length: 6 }, (_, i) => ({
        url: `https://news.ycombinator.com/item?id=${i}`,
        platform: 'Hacker News',
        painScore: 3,
      })),
    ];
    const { selected, platformCounts } = selectBalancedSnippets(items, 12);
    assert.equal(platformCounts['App Store'], 3);
    assert.equal(platformCounts['Hacker News'], 6);
    assert.equal(selected.length, 9);
  });
});

describe('hasSpendSignal', () => {
  it('accepts proof that names money, measured time, paid help or lost business', () => {
    for (const proof of [
      'We pay $49/mo for a tool that still misses half the receipts',
      'costs us 300 dollars a month',
      'I lose 6 hours every month chasing clients',
      'spend hours every week copying invoices into Xero',
      'we hired a VA just to send reminders',
      'we keep losing clients because quotes go out late',
    ]) {
      assert.equal(hasSpendSignal(proof), true, proof);
    }
  });

  it('rejects vague effort, frustration, and negated spend claims', () => {
    for (const proof of [
      'getting those backgrounds identical is actually hard work for professionals',
      'this is so frustrating and annoying',
      'everyone hates doing this',
      'we have no budget for software right now',
      'why would anyone pay for this?',
      'looking for a free alternative',
      '',
    ]) {
      assert.equal(hasSpendSignal(proof), false, proof);
    }
  });

  it('drops ungrounded/hallucinated paymentEvidence during normalization', () => {
    const snippets = [
      {
        url: 'https://www.reddit.com/r/x/comments/1/a/',
        title: 'Manual work',
        content: 'I copy rows between spreadsheets every Friday and it is annoying.',
        platform: 'Reddit',
      },
    ];
    const [idea] = normalizeExtractedIdeas(
      [
        {
          problemSummary: 'p',
          proposedMicroSaaS: 'm',
          willingnessToPayScore: 9,
          sourceUrls: [snippets[0].url],
          paymentEvidence: 'We pay a VA $500/mo to do this',
        },
      ],
      'n',
      snippets
    ).ideas;
    assert.equal(idea.paymentEvidence, '');
    assert.equal(idea.willingnessToPayScore, 5);
  });

  it('drops vague proof during normalization, which caps willingness to pay', () => {
    const snippets = [
      { url: 'https://www.reddit.com/r/x/comments/1/a/', title: 't', content: 'c', platform: 'Reddit' },
    ];
    const [idea] = normalizeExtractedIdeas(
      [
        {
          problemSummary: 'p',
          proposedMicroSaaS: 'm',
          willingnessToPayScore: 8,
          sourceUrls: [snippets[0].url],
          paymentEvidence: 'it is actually hard work for professionals',
        },
      ],
      'n',
      snippets
    ).ideas;
    assert.equal(idea.paymentEvidence, '');
    assert.equal(idea.willingnessToPayScore, 5);
  });
});
