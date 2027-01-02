import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Project } from '../models/Project.js';
import {
  computeNicheScore,
  confirmedPaidCompetitors,
  GATE0,
  highestMonthlyPrice,
  snapshotNicheScore,
  withNicheScore,
} from '../services/nicheScoreService.js';

const NOW = Date.parse('2026-12-31T00:00:00Z');
const reddit = (sub, id) => `https://www.reddit.com/r/${sub}/comments/${id}/x/`;

/** An idea that passes every Gate 0 check. */
const strongIdea = (overrides = {}) => ({
  niche: 'Invoice chasing',
  problemSummary: 'Small firms chase overdue invoices by hand.',
  targetCustomer: 'Small service businesses',
  proposedMicroSaaS: 'Automatic polite payment reminders',
  monetizationModel: '$49/mo',
  problemType: 'workflow_gap',
  buyerType: 'business',
  audienceReach: 'mass',
  audienceExamples: ['cleaning companies', 'agencies', 'plumbers'],
  paymentEvidence: 'we pay $200 a month for this',
  firstCustomerChannel: 'r/smallbusiness and the QuickBooks App Store',
  sourceUrls: [
    reddit('smallbusiness', 1),
    reddit('smallbusiness', 2),
    reddit('freelance', 3),
    reddit('agency', 4),
    'https://news.ycombinator.com/item?id=5',
  ],
  similarProducts: [{ name: 'Chaser', pricing: 'From $40/mo to $199/mo', verification: 'live-signal' }],
  competitorsResearchedAt: '2026-12-01T00:00:00Z',
  latestEvidenceAt: '2026-11-01T00:00:00Z',
  validationScorecard: { soloBuildability: 7 },
  verification: { status: 'supported', sellable: true },
  ...overrides,
});
const score = (overrides) => computeNicheScore(strongIdea(overrides), NOW);
const criterion = (result, key) => result.criteria.find((c) => c.key === key);

describe('Gate 0 recommendation', () => {
  it('says pursue only when every check passes', () => {
    const result = score();
    assert.equal(result.recommendation, 'pursue');
    assert.equal(result.coverage, 1);
    assert.ok(result.score >= 90 && result.score <= 100);
    assert.deepEqual(result.warnings, []);
  });

  it('asks for evidence, instead of parking, when there are too few posts', () => {
    const result = score({ sourceUrls: [reddit('smallbusiness', 1)] });
    assert.equal(result.recommendation, 'needs_evidence');
    assert.match(result.reasons.join('\n'), /1 of 5/);
    assert.match(result.reasons.join('\n'), /2 separate communities/);
  });

  it('counts the same post once and several posts in one community as one community', () => {
    const post = reddit('smallbusiness', 1);
    assert.match(criterion(score({ sourceUrls: [post, `${post}/`] }), 'painSignals').reason, /1 post from 1 community/);
    const five = score({ sourceUrls: [1, 2, 3, 4, 5].map((id) => reddit('smallbusiness', id)) });
    assert.equal(five.recommendation, 'needs_evidence');
    assert.equal(five.reasons.length, 1);
  });

  it('asks for a recent post, and for the evidence check that never ran', () => {
    assert.match(score({ latestEvidenceAt: '2025-06-01' }).reasons[0], /last 12 months/);
    assert.match(score({ verification: { status: 'unchecked' } }).reasons[0], /posts checked/);
  });

  it('parks when facts speak against the idea', () => {
    const parked = {
      'nobody pays': { similarProducts: [], paymentEvidence: '', incumbentTools: ['Excel'] },
      'unsupported by its posts': { verification: { status: 'unsupported' } },
      'judge says unsellable': { verification: { status: 'supported', sellable: false } },
      'one product flaw': { problemType: 'vendor_bug' },
      'cheap consumer app without a free channel': {
        buyerType: 'consumer',
        monetizationModel: '$5/mo',
        firstCustomerChannel: '',
      },
    };
    for (const [name, overrides] of Object.entries(parked)) {
      const result = score(overrides);
      assert.equal(result.recommendation, 'park', name);
      assert.ok(result.reasons[0].length > 10, name);
    }
  });

  it('does not park a consumer app that costs $10 or more, or has a free channel', () => {
    assert.notEqual(score({ buyerType: 'consumer', monetizationModel: '$5/mo' }).recommendation, 'park');
  });

  it('parks a fully evidenced idea with a low score', () => {
    const result = score({
      buyerType: 'consumer',
      audienceReach: 'narrow',
      firstCustomerChannel: 'word of mouth',
      similarProducts: [{ name: 'Cheapo', pricing: '$12/mo', verification: 'site-checked' }],
      validationScorecard: { soloBuildability: 9 },
    });
    assert.equal(result.recommendation, 'park');
    assert.match(result.reasons[0], /below the 60/);
    assert.equal(result.warnings.length, 1);
  });

  it('flags easily copied ideas without parking them', () => {
    const result = score({ validationScorecard: { soloBuildability: GATE0.weekendCloneable } });
    assert.equal(result.recommendation, 'pursue');
    assert.match(result.warnings[0], /copy/i);
  });
});

describe('Gate 0 missing data', () => {
  it('leaves unknown criteria out of the score and never recommends pursuing on thin data', () => {
    const old = {
      problemSummary: 'x',
      monetizationModel: '$19/mo',
      sourceUrls: [reddit('photography', 1)],
      validationScorecard: { soloBuildability: 9 },
    };
    const result = computeNicheScore(old, NOW);
    for (const key of ['buyer', 'expansion', 'paidCompetitor']) {
      assert.equal(criterion(result, key).status, 'unknown', key);
      assert.equal(criterion(result, key).points, null, key);
    }
    assert.equal(result.knownCriteria, 5);
    assert.equal(result.coverage, 0.6);
    assert.equal(criterion(result, 'demandChannel').status, 'partial');
    assert.match(criterion(result, 'demandChannel').reason, /r\/photography/);
    const hn = computeNicheScore({ ...old, sourceUrls: ['https://news.ycombinator.com/item?id=1'] }, NOW);
    assert.equal(criterion(hn, 'demandChannel').status, 'unknown');
    assert.match(hn.reasons.join(' '), /Too few checks/);
    assert.equal(result.recommendation, 'needs_evidence');
  });

  it('survives an empty idea', () => {
    for (const empty of [{}, null, undefined]) {
      assert.equal(computeNicheScore(empty, NOW).recommendation, 'needs_evidence');
    }
  });

  it('does not accept competitors from model memory as proof', () => {
    const products = [
      { name: 'Real', pricing: '$49/mo', verification: 'site-checked' },
      { name: 'Free one', pricing: 'Free', verification: 'live-signal' },
      { name: 'From memory', pricing: '$99/mo', verification: 'unverified' },
      { name: 'Quote', pricing: 'Custom / quote-based', verification: 'live-signal' },
    ];
    assert.deepEqual(
      confirmedPaidCompetitors({ similarProducts: products }).map((p) => p.name),
      ['Real', 'Quote']
    );
    const result = score({ similarProducts: [products[2]], paymentEvidence: '' });
    assert.equal(criterion(result, 'paidCompetitor').status, 'partial');
    assert.equal(result.recommendation, 'needs_evidence');
  });
});

describe('Gate 0 price ceiling', () => {
  it('reads the highest monthly price', () => {
    const cases = {
      'Free / $24-$99/mo per location': 99,
      'From $49–$69/mo': 69,
      '$1,500+/yr': 125,
      '~$300/year': 25,
      '$19/mo for up to 3 listings, $39/mo for up to 10': 39,
      '₹5,000/mo': 60,
      Free: null,
      '': null,
    };
    for (const [text, price] of Object.entries(cases)) assert.equal(highestMonthlyPrice(text), price, text);
  });

  it('trusts confirmed competitor prices more than our own suggestion', () => {
    const own = criterion(score({ similarProducts: [], monetizationModel: '$99/mo' }), 'priceCeiling');
    const market = criterion(score(), 'priceCeiling');
    assert.ok(market.points > own.points);
    assert.match(own.reason, /our own suggested price/);
  });
});

describe('Gate 0 single-country ideas', () => {
  it('scores them lower without matching ordinary words', () => {
    assert.equal(criterion(score({ targetCustomer: 'Shops filing GST returns' }), 'globalSellability').status, 'weak');
    assert.equal(
      criterion(score({ targetCustomer: 'Teams that need neet notes' }), 'globalSellability').status,
      'strong'
    );
  });
});

describe('Gate 0 output', () => {
  it('uses weights that add up to 100', () => {
    assert.equal(
      score().criteria.reduce((sum, c) => sum + c.weight, 0),
      100
    );
  });

  it('is attached to starred ideas only', () => {
    assert.ok(withNicheScore({ isBookmarked: true }).nicheScore);
    assert.equal('nicheScore' in withNicheScore({ isBookmarked: false }), false);
  });

  it('gives projects a snapshot the model accepts, including unknown criteria', () => {
    const nicheScore = snapshotNicheScore({ sourceUrls: [reddit('a', 1)] }, NOW);
    const project = new Project({ name: 'Test', slug: 'test', nicheScore });
    assert.equal(project.validateSync(), undefined);
    assert.equal(project.nicheScore.recommendation, 'needs_evidence');
    // The API sends toObject() as JSON, where a Mongoose Map would become {}.
    const { points } = JSON.parse(JSON.stringify(project.toObject())).nicheScore;
    assert.equal(points.buyer, null);
    assert.equal(points.painSignals, 2.4);
    assert.equal(new Project({ name: 'No idea', slug: 'none' }).nicheScore, null);
  });
});
