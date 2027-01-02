/**
 * Gate 0: is a starred idea worth a landing page? (docs/FACTORY_PLAN.md, section 2)
 *
 * Scores eight weighted criteria from what is already stored on the idea and suggests
 * pursue / needs_evidence / park. Missing data is never treated as a bad result: unknown
 * criteria are left out of the score and listed as something to find out. The suggestion
 * never blocks anything; the founder decides. Pure functions only.
 */
import { canonicalUrl } from './ideaNormalizer.js';
import { communityKeyFromUrl, lacksAffordableChannel, namedPaidTools } from './marketReachService.js';
import { assessSellability } from './sellabilityService.js';

/** Raise when criteria, weights or thresholds change, so project snapshots stay comparable. */
export const NICHE_SCORE_VERSION = 1;
export const RECOMMENDATIONS = ['pursue', 'needs_evidence', 'park'];

export const GATE0 = {
  minPainPosts: 5,
  minCommunities: 2,
  maxEvidenceAgeDays: 365,
  /** Pursue at or above this score, once nothing is missing. */
  pursueScore: 60,
  /** Share of the total weight that must be known before the score means anything. */
  minCoverage: 0.6,
  priceCeiling: 50,
  entryPrice: 29,
  /** Solo-buildability (1-10) from which anyone could rebuild the product in a weekend. */
  weekendCloneable: 9,
};

const CRITERIA = [
  { key: 'painSignals', label: 'Independent pain posts', weight: 20, assess: assessPainSignals },
  { key: 'paidCompetitor', label: 'People already pay', weight: 15, assess: assessPaidCompetitor },
  { key: 'buyer', label: 'Business buyer', weight: 15, assess: assessBuyer },
  { key: 'priceCeiling', label: 'Room to charge $50+/month', weight: 15, assess: assessPriceCeiling },
  { key: 'demandChannel', label: 'Existing demand channel', weight: 10, assess: assessDemandChannel },
  { key: 'cloneResistance', label: 'Hard to copy', weight: 10, assess: assessCloneResistance },
  { key: 'expansion', label: 'Room to expand', weight: 10, assess: assessExpansion },
  { key: 'globalSellability', label: 'Sells in many countries', weight: 5, assess: assessGlobalSellability },
];

// Rough conversion, only used to compare a price with the $29 and $50 thresholds.
const USD_PER_UNIT = { $: 1, '€': 1, '£': 1, '₹': 0.012 };
const PRICE_PATTERN =
  /([$€£₹])\s?(\d[\d,]*(?:\.\d+)?)(?:\s?[–—-]\s?[$€£₹]?\s?(\d[\d,]*(?:\.\d+)?))?\+?(\s*(?:\/|per|a|an|billed)?\s*(?:yr|year|yearly|annual(?:ly)?)\b)?/gi;

/** Highest price in a pricing text as approximate USD per month, or null when none is stated. */
export function highestMonthlyPrice(text) {
  const prices = [...String(text || '').matchAll(PRICE_PATTERN)].flatMap(([, currency, low, high, yearly]) =>
    [low, high]
      .filter(Boolean)
      .map((n) => (Number(n.replace(/,/g, '')) * USD_PER_UNIT[currency]) / (yearly ? 12 : 1))
      .filter((n) => n > 0)
  );
  return prices.length ? Math.max(...prices) : null;
}

const isPaid = (product) =>
  highestMonthlyPrice(product?.pricing) !== null || /\b(custom|quote|paid)\b/i.test(String(product?.pricing || ''));

/** Competitors that charge money and whose existence was confirmed (not from model memory). */
export function confirmedPaidCompetitors(idea) {
  return (idea?.similarProducts || []).filter(
    (p) => ['live-signal', 'site-checked'].includes(p?.verification) && isPaid(p)
  );
}

function painEvidence(idea) {
  const urls = idea?.sourceUrls || [];
  const posts = new Set(urls.map(canonicalUrl).filter(Boolean));
  const communities = new Set(urls.map(communityKeyFromUrl).filter(Boolean));
  return { posts: posts.size, communities: communities.size };
}

const paymentQuote = (idea) => String(idea?.paymentEvidence || '').trim();
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// Each assessor returns { value: 0-1 or null when unknown, reason }.

function assessPainSignals(idea) {
  const { posts, communities } = painEvidence(idea);
  const spread = communities >= GATE0.minCommunities ? 0.4 : 0;
  return {
    value: Math.min(1, posts / GATE0.minPainPosts) * 0.6 + (posts > 0 ? spread : 0),
    reason: `${plural(posts, 'post')} from ${plural(communities, 'community', 'communities')}`,
  };
}

function assessPaidCompetitor(idea) {
  const paid = confirmedPaidCompetitors(idea);
  if (paid.length > 0) {
    const names = paid.slice(0, 3).map((p) => p.name);
    return { value: 1, reason: `Confirmed paid products: ${names.join(', ')}` };
  }
  if (paymentQuote(idea)) return { value: 0.7, reason: 'A cited post mentions money or paid time being spent' };
  const unconfirmed = [
    ...(idea?.similarProducts || []).filter(isPaid).map((p) => p.name),
    ...namedPaidTools(idea?.incumbentTools),
  ];
  if (unconfirmed.length > 0) {
    return {
      value: 0.4,
      reason: `Named but not confirmed as paid products: ${[...new Set(unconfirmed)].slice(0, 3).join(', ')}`,
    };
  }
  if (idea?.competitorsResearchedAt) return { value: 0, reason: 'Competitor search found no paid product' };
  return { value: null, reason: 'Competitors not researched yet' };
}

function assessBuyer(idea) {
  switch (idea?.buyerType) {
    case 'business':
      return { value: 1, reason: 'Sold to businesses' };
    case 'professional':
      return { value: 0.8, reason: 'Sold to working professionals' };
    case 'consumer':
      return { value: 0.3, reason: 'Sold to consumers, who pay less and leave sooner' };
    case 'hobbyist':
      return { value: 0, reason: 'Sold to hobbyists, who rarely pay' };
    default:
      return { value: null, reason: 'Buyer type not recorded' };
  }
}

function priceValue(price) {
  if (price >= GATE0.priceCeiling) return 1;
  return price >= GATE0.entryPrice ? 0.5 : 0.1;
}

function assessPriceCeiling(idea) {
  const competitorPrices = confirmedPaidCompetitors(idea)
    .map((p) => highestMonthlyPrice(p.pricing))
    .filter((n) => n !== null);
  if (competitorPrices.length > 0) {
    const top = Math.max(...competitorPrices);
    return { value: priceValue(top), reason: `Confirmed competitors charge up to about $${Math.round(top)}/month` };
  }
  const own = highestMonthlyPrice(idea?.monetizationModel);
  if (own === null) return { value: null, reason: 'No price stated' };
  // The idea's own price is an AI suggestion, so it earns at most a partial score.
  return {
    value: priceValue(own) * 0.6,
    reason: `Only our own suggested price, up to about $${Math.round(own)}/month`,
  };
}

const DEMAND_CHANNEL =
  /\br\/\w+|\b(reddit|subreddit|app store|play store|marketplace|plugin directory|directory|directories|chrome web store|shopify|wordpress|atlassian|jira|monday\.com|alternatives?|google search|search (query|queries|for)|forum|community|facebook groups?|slack|discord)\b/i;

function assessDemandChannel(idea) {
  const channel = String(idea?.firstCustomerChannel || '').trim();
  if (channel) {
    return DEMAND_CHANNEL.test(channel)
      ? { value: 1, reason: channel }
      : { value: 0.5, reason: `Not a marketplace, search or community: ${channel}` };
  }
  // Communities where people already raise the problem are a place to reach them.
  const communities = (idea?.sourceUrls || []).map(communityKeyFromUrl).filter((key) => key?.startsWith('r/'));
  if (communities.length > 0) {
    return { value: 0.5, reason: `People raise it in ${[...new Set(communities)].slice(0, 3).join(', ')}` };
  }
  // Older ideas were saved before channels were recorded; audienceReach arrived with them.
  if (idea?.audienceReach) return { value: 0, reason: 'No place to find the first buyers was named' };
  return { value: null, reason: 'Channel not recorded' };
}

function assessCloneResistance(idea) {
  const ease = idea?.validationScorecard?.soloBuildability;
  if (typeof ease !== 'number') return { value: null, reason: 'Build difficulty not estimated' };
  const reason = `AI rates it ${ease}/10 for how easily one person can build it`;
  if (ease >= GATE0.weekendCloneable) return { value: 0.1, reason };
  if (ease === 8) return { value: 0.5, reason };
  return { value: ease >= 5 ? 0.7 : 1, reason };
}

function assessExpansion(idea) {
  if (!idea?.audienceReach) return { value: null, reason: 'Audience size not recorded' };
  if (idea.audienceReach === 'narrow') return { value: 0.2, reason: 'One small audience' };
  const groups = idea.audienceExamples || [];
  return groups.length >= 3
    ? { value: 1, reason: `Same problem for ${groups.slice(0, 3).join(', ')}` }
    : { value: 0.7, reason: 'Large audience, few other buyer groups named' };
}

// Case-sensitive, so acronyms such as UPI and NEET do not match ordinary words.
const ONE_COUNTRY =
  /\b(GST|GSTIN|Aadhaar|UPI|UPSC|TNPSC|NEET|India|Indian|IRS|1099|W-2|HIPAA|Medicare|Medicaid|HMRC|NHS|UK|Australia|Australian|Canada|Canadian|NDIS)\b/;

function assessGlobalSellability(idea) {
  const text = [idea?.niche, idea?.problemSummary, idea?.targetCustomer, idea?.proposedMicroSaaS].join(' ');
  const match = text.match(ONE_COUNTRY);
  return match
    ? { value: 0.2, reason: `Mentions "${match[0]}", which ties it to one country` }
    : { value: 1, reason: 'No single-country rule or market mentioned' };
}

function statusOf(value) {
  if (value === null) return 'unknown';
  if (value >= 0.7) return 'strong';
  return value >= 0.4 ? 'partial' : 'weak';
}

/** Facts that settle the question against the idea, whatever its score. */
function findParkReasons(idea) {
  const reasons = [];
  const sellability = assessSellability(idea);
  if (!sellability.sellable) reasons.push(sellability.reason);
  if (idea?.verification?.status === 'unsupported') reasons.push('The cited posts do not show this problem');
  if (idea?.verification?.sellable === false) {
    reasons.push(idea.verification.sellableReason || 'The evidence check found buyers would not pay for this');
  }
  if (lacksAffordableChannel(idea)) {
    reasons.push('Consumer app under $10/month with no free way to reach buyers');
  }
  if (assessPaidCompetitor(idea).value === 0) {
    reasons.push('No paid competitor and no sign that anyone spends money on this');
  }
  return reasons;
}

/** What still has to be found out before the idea can be pursued. */
function findMissingEvidence(idea, coverage, now) {
  const missing = [];
  const { posts, communities } = painEvidence(idea);
  if (posts < GATE0.minPainPosts) missing.push(`Find more pain posts: ${posts} of ${GATE0.minPainPosts} so far`);
  if (communities < GATE0.minCommunities) {
    missing.push(`Find the problem in at least ${GATE0.minCommunities} separate communities`);
  }
  const newest = idea?.latestEvidenceAt ? new Date(idea.latestEvidenceAt).getTime() : NaN;
  if (Number.isFinite(newest) && now - newest > GATE0.maxEvidenceAgeDays * 86_400_000) {
    missing.push('Find a pain post from the last 12 months');
  }
  if (confirmedPaidCompetitors(idea).length === 0 && !paymentQuote(idea)) {
    missing.push('Confirm a paid competitor: run "Find competitors"');
  }
  if (idea?.sourceUrls?.length > 0 && idea.verification?.status !== 'supported') {
    missing.push('Have the cited posts checked: run "Find more evidence"');
  }
  if (coverage < GATE0.minCoverage) missing.push('Too few checks have data for the score to be reliable');
  return missing;
}

/**
 * Score an idea for Gate 0.
 * @returns {{ version: number, score: number|null, coverage: number, knownCriteria: number,
 *   recommendation: 'pursue'|'needs_evidence'|'park', reasons: string[], warnings: string[],
 *   criteria: Array<{ key: string, label: string, weight: number, points: number|null, status: string, reason: string }> }}
 */
export function computeNicheScore(idea, now = Date.now()) {
  const assessed = CRITERIA.map(({ key, label, weight, assess }) => ({ key, label, weight, ...assess(idea) }));
  const known = assessed.filter((c) => c.value !== null);
  const totalWeight = assessed.reduce((sum, c) => sum + c.weight, 0);
  const knownWeight = known.reduce((sum, c) => sum + c.weight, 0);
  const coverage = knownWeight / totalWeight;
  const score = knownWeight
    ? Math.round((known.reduce((sum, c) => sum + c.value * c.weight, 0) / knownWeight) * 100)
    : null;

  const parkReasons = findParkReasons(idea);
  const missing = findMissingEvidence(idea, coverage, now);
  let recommendation = 'pursue';
  let reasons = [`Passes every Gate 0 check with ${score}/100`];
  if (parkReasons.length > 0) {
    recommendation = 'park';
    reasons = parkReasons;
  } else if (missing.length > 0) {
    recommendation = 'needs_evidence';
    reasons = missing;
  } else if (score < GATE0.pursueScore) {
    recommendation = 'park';
    reasons = [`Scores ${score}/100, below the ${GATE0.pursueScore} needed to pursue`];
  }

  const ease = idea?.validationScorecard?.soloBuildability;
  const warnings = ease >= GATE0.weekendCloneable ? ['Easy to copy: someone else could rebuild this in a weekend'] : [];

  return {
    version: NICHE_SCORE_VERSION,
    score,
    coverage: Math.round(coverage * 100) / 100,
    knownCriteria: known.length,
    recommendation,
    reasons,
    warnings,
    criteria: assessed.map(({ value, ...c }) => ({
      ...c,
      points: value === null ? null : Math.round(value * c.weight * 10) / 10,
      status: statusOf(value),
    })),
  };
}

/** Attach the Gate 0 score to starred ideas; other ideas are returned unchanged. */
export function withNicheScore(idea) {
  return idea?.isBookmarked ? { ...idea, nicheScore: computeNicheScore(idea) } : idea;
}

/** The part of the score kept on a project, to compare later results with what Gate 0 said. */
export function snapshotNicheScore(idea, now = Date.now()) {
  const { version, score, coverage, recommendation, criteria } = computeNicheScore(idea, now);
  const points = Object.fromEntries(criteria.map((c) => [c.key, c.points]));
  return { version, score, coverage, recommendation, points, scoredAt: new Date(now) };
}
