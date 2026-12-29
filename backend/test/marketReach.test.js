import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { currentEmbeddings, EMBEDDING_TEXT_VERSION } from '../services/ideaDedupeService.js';
import { blendTotalScore, normalizeExtractedIdeas } from '../services/ideaNormalizer.js';
import { applyVerificationVerdicts } from '../services/ideaPipelineService.js';
import { COMMON_JOBS, matchSubredditsForNiche, pickNextIndustryVertical } from '../services/industryCatalog.js';
import {
  broadMarketFilter,
  communityKeyFromUrl,
  computeReachScore,
  filterBroadPaidIdeas,
  hasDemandProof,
  lacksAffordableChannel,
  lowestMonthlyPrice,
  namedPaidTools,
  narrowerReach,
} from '../services/marketReachService.js';
import { extractIdeasWithoutAi } from '../services/ruleBasedExtractor.js';
import { assessSellability, hasSpendSignal, isGroundedInText } from '../services/sellabilityService.js';

const reddit = (sub, id) => `https://www.reddit.com/r/${sub}/comments/${id}/x/`;

describe('market reach', () => {
  it('scores mass audiences above one industry above a specialty', () => {
    const base = { sourceUrls: [reddit('smallbusiness', 1)], paymentEvidence: 'we pay $40/mo', incumbentTools: [] };
    const [mass, industry, narrow] = ['mass', 'industry', 'narrow'].map((audienceReach) =>
      computeReachScore({ ...base, audienceReach })
    );
    assert.ok(mass > industry && industry > narrow);
    assert.equal(computeReachScore(base), null);
  });

  it('rewards separate communities, not several posts in the same one', () => {
    const idea = { audienceReach: 'mass', incumbentTools: [] };
    const same = computeReachScore({ ...idea, sourceUrls: [reddit('freelance', 1), reddit('Freelance', 2)] });
    const spread = computeReachScore({ ...idea, sourceUrls: [reddit('freelance', 1), reddit('smallbusiness', 2)] });
    assert.equal(spread, same + 1);
    assert.equal(communityKeyFromUrl('https://news.ycombinator.com/item?id=1'), 'news.ycombinator.com');
    assert.equal(communityKeyFromUrl('nope'), null);
  });

  it('counts paid tools, not spreadsheets or free apps, as proof of demand', () => {
    assert.deepEqual(namedPaidTools(['Excel', 'WhatsApp', 'Gmail', 'QuickBooks']), ['QuickBooks']);
    assert.equal(hasDemandProof({ incumbentTools: ['Google Sheets'], paymentEvidence: '' }), false);
    assert.equal(hasDemandProof({ incumbentTools: ['Calendly'] }), true);
  });

  it('drops small audiences and ideas nobody is shown to pay for', () => {
    const paid = { paymentEvidence: 'we pay $40/mo' };
    const res = filterBroadPaidIdeas([
      { ...paid, audienceReach: 'mass' },
      { ...paid, audienceReach: 'narrow' },
      { audienceReach: 'mass', incumbentTools: ['Excel'] },
      { ...paid, audienceReach: null },
    ]);
    assert.equal(res.ideas.length, 2);
    assert.equal(res.tooNarrow, 1);
    assert.equal(res.noDemandProof, 1);
  });

  it('takes the more cautious reach claim', () => {
    assert.equal(narrowerReach('mass', 'industry'), 'industry');
    assert.equal(narrowerReach(null, 'mass'), 'mass');
    assert.equal(narrowerReach('bogus', undefined), null);
  });

  it('ranks a broad idea above an equally strong idea for one industry', () => {
    assert.ok(blendTotalScore(35, 6, 9) > blendTotalScore(35, 6, 5));
    assert.equal(blendTotalScore(50, 10, 10), 50);
  });
});

describe('judge verdict on audience size', () => {
  const idea = {
    audienceReach: 'mass',
    paymentEvidence: 'we pay $40/mo',
    sourceUrls: [reddit('smallbusiness', 1)],
    validationScorecard: { modelScore: 35, evidenceScore: 6, reachScore: 7, totalScore: 34 },
  };
  const verdict = (audienceReach) => ({ supported: true, confidence: 8, reason: '', sellable: true, audienceReach });

  it('drops an idea the judge finds narrow and rescores one it downgrades', () => {
    const { ideas, tooNarrow } = applyVerificationVerdicts([idea, idea], [verdict('narrow'), verdict('industry')]);
    assert.equal(tooNarrow, 1);
    assert.equal(ideas.length, 1);
    assert.equal(ideas[0].audienceReach, 'industry');
    assert.equal(ideas[0].validationScorecard.reachScore, 5);
    assert.equal(ideas[0].validationScorecard.totalScore, blendTotalScore(35, 6, 5));
  });

  it('never upgrades the claim and tolerates judges that omit it', () => {
    const industry = { ...idea, audienceReach: 'industry' };
    const { ideas } = applyVerificationVerdicts([industry, idea], [verdict('mass'), verdict(undefined)]);
    assert.equal(ideas[0].audienceReach, 'industry');
    assert.equal(ideas[1].audienceReach, 'mass');
  });
});

describe('extracted reach fields', () => {
  it('keeps valid values and cleans the examples', () => {
    const url = reddit('smallbusiness', 1);
    const { ideas } = normalizeExtractedIdeas(
      [
        {
          problemSummary: 'p',
          proposedMicroSaaS: 'm',
          sourceUrls: [url],
          audienceReach: 'MASS',
          audienceExamples: [' cleaners ', '', 'designers'],
        },
      ],
      'n',
      [{ url, title: 't', content: 'c', platform: 'Reddit' }]
    );
    assert.equal(ideas[0].audienceReach, 'mass');
    assert.deepEqual(ideas[0].audienceExamples, ['cleaners', 'designers']);
    assert.equal(ideas[0].validationScorecard.reachScore, 6);
  });
});

describe('everyday job catalog', () => {
  it('has complete entries for a large audience', () => {
    for (const job of COMMON_JOBS) {
      assert.ok(['mass', 'industry'].includes(job.reach), job.industry);
      assert.ok(job.searchTerm && job.subreddits.length >= 3 && job.seedTopics.length >= 4, job.industry);
    }
  });

  it('skips only the latest jobs, so a full history does not exhaust the rotation', () => {
    const history = COMMON_JOBS.map((j) => j.industry);
    let pool = [];
    pickNextIndustryVertical(history, (p) => {
      pool = p;
      return p[0];
    });
    assert.equal(pool.length, COMMON_JOBS.length - 6);
  });

  it('still finds trade communities when a trade is scanned by name', () => {
    assert.ok(matchSubredditsForNiche('guest check-in').includes('airbnb_hosts'));
  });
});

describe('consumer ideas', () => {
  const app = {
    buyerType: 'consumer',
    problemType: 'underserved_segment',
    audienceReach: 'mass',
    monetizationModel: '$5/mo or $39/year',
    paymentEvidence: 'I paid $99 a year for a budget app and cancelled it',
    firstCustomerChannel: 'r/personalfinance',
    sourceUrls: [reddit('personalfinance', 1)],
  };

  it('keeps consumer apps people already pay for', () => {
    assert.equal(assessSellability(app).sellable, true);
    assert.equal(filterBroadPaidIdeas([app]).ideas.length, 1);
  });

  it('still drops minor annoyances and unpaid hobbies', () => {
    assert.equal(assessSellability({ ...app, problemType: 'consumer_annoyance' }).sellable, false);
    assert.equal(assessSellability({ ...app, buyerType: 'hobbyist' }).sellable, false);
  });

  it('needs money spent, not just lost time', () => {
    const timeOnly = { ...app, paymentEvidence: 'I lose 3 hours every week planning meals' };
    assert.equal(hasDemandProof(timeOnly), false);
    assert.equal(hasDemandProof({ ...timeOnly, buyerType: 'business' }), true);
  });

  it('needs a free channel when priced under $10 a month', () => {
    const noChannel = { ...app, firstCustomerChannel: '' };
    assert.equal(filterBroadPaidIdeas([noChannel]).noChannel, 1);
    assert.equal(lacksAffordableChannel({ ...noChannel, monetizationModel: '$15/month' }), false);
    assert.equal(lacksAffordableChannel({ ...noChannel, buyerType: 'business' }), false);
  });

  it('reads the lowest monthly price', () => {
    assert.equal(lowestMonthlyPrice('$12/month or $60/year'), 5);
    assert.equal(lowestMonthlyPrice('$29/mo'), 29);
    assert.equal(lowestMonthlyPrice('Subscription'), null);
  });

  it('accepts reviews of several apps as consumer evidence, but not of one', () => {
    const review = (id) => `https://apps.apple.com/us/app/x/id${id}#r1`;
    assert.equal(assessSellability({ ...app, sourceUrls: [review(1), review(2)] }).sellable, true);
    assert.equal(assessSellability({ ...app, sourceUrls: [review(1)] }).sellable, false);
  });

  it('labels consumer topics correctly without AI', () => {
    const [idea] = extractIdeasWithoutAi(
      'budget app',
      [
        {
          title: 'Budget app got too expensive',
          url: reddit('ynab', 7),
          content:
            'I paid $99 a year for this budget app and it is too expensive now. Is there an app that costs less?',
          platform: 'Reddit',
        },
      ],
      { industry: 'Personal Budgeting & Bills' }
    ).ideas;
    assert.equal(idea.buyerType, 'consumer');
    assert.equal(idea.firstCustomerChannel, 'r/ynab');
    assert.equal(filterBroadPaidIdeas([idea]).ideas.length, 1);
  });
});

describe('free workarounds', () => {
  it('are never counted as tools people pay for, however they are worded', () => {
    assert.deepEqual(
      namedPaidTools(['Excel spreadsheets', 'Paper slips', 'Whiteboards', 'email', 'manual data entry', 'QuickBooks']),
      ['QuickBooks']
    );
  });
});

describe('broad market filter', () => {
  it('only accepts ideas whose evidence was checked', () => {
    assert.deepEqual(broadMarketFilter(5.7), {
      'validationScorecard.reachScore': { $gte: 5 },
      'verification.status': 'supported',
    });
    assert.equal(broadMarketFilter(50)['validationScorecard.reachScore'].$gte, 10);
  });

  it('leaves No-AI ideas unchecked, so they never qualify', () => {
    const { ideas } = extractIdeasWithoutAi(
      'overdue invoices',
      [
        {
          title: 'Clients keep ignoring overdue invoices',
          url: reddit('smallbusiness', 9),
          content:
            'We pay $200 a month for QuickBooks and still chase overdue invoices by hand. Is there a tool for this?',
          platform: 'Reddit',
        },
      ],
      { industry: 'Getting Paid & Invoicing' }
    );
    assert.ok(ideas.length > 0);
    for (const idea of ideas) assert.notEqual(idea.verification.status, broadMarketFilter(5)['verification.status']);
  });
});

describe('payment proof', () => {
  it('accepts first-person payment and judges each clause on its own', () => {
    for (const proof of [
      'we pay Zapier every month',
      'We pay our staff to do this manually',
      "I pay a bookkeeper $400 a month, I don't have a budget for more",
      'We pay $200/mo for Jobber and it is not worth paying more',
    ]) {
      assert.equal(hasSpendSignal(proof), true, proof);
    }
    assert.equal(hasSpendSignal('I pay attention to this every day'), false);
    assert.equal(hasSpendSignal('Businesses use an app yet still send invoice reminders by hand'), false);
    assert.equal(hasSpendSignal('why would anyone pay $50 for this?'), false);
  });

  it('requires every number to appear in the source as a whole number', () => {
    const source = 'We lose 15 hours weekly on invoices and pay $1,200 a year';
    assert.equal(isGroundedInText('lose 5 hours weekly on invoices', source), false);
    assert.equal(isGroundedInText('pay $49 and lose 15 hours weekly on invoices', source), false);
    assert.equal(isGroundedInText('they lose 15 hours weekly, pay $1200 a year', source), true);
    assert.equal(isGroundedInText('lose 5 hours weekly', 'we lose five hours weekly'), true);
  });
});

describe('currentEmbeddings', () => {
  it('ignores vectors built from an older text format', () => {
    const docs = [
      { embedding: [1, 0] },
      { embedding: [0, 1], embeddingVersion: EMBEDDING_TEXT_VERSION },
      { embeddingVersion: EMBEDDING_TEXT_VERSION },
    ];
    assert.deepEqual(currentEmbeddings(docs), [[0, 1]]);
  });
});
