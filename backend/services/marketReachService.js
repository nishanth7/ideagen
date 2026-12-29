/**
 * Market reach: is this a problem a LARGE group already pays to solve?
 *
 * Reach combines what the AI claims (who else has this exact problem) with what
 * can be measured from the cited posts (how many separate communities raised it,
 * whether paid tools or spending are named). Pure functions only.
 */

/**
 * mass     = most small businesses or freelancers, or millions of people
 * industry = one large industry (100,000+ businesses) or consumer group (1M+ people)
 * narrow   = one trade specialty, job title or tool's user base
 */
export const AUDIENCE_REACH = ['mass', 'industry', 'narrow'];

const REACH_POINTS = { mass: 6, industry: 4, narrow: 1 };
const REACH_RANK = { mass: 2, industry: 1, narrow: 0 };

export const GENERIC_WORKAROUNDS =
  /^(spreadsheets?|excel|google sheets|email|whatsapp|pen and paper|paper|manual( work)?|notebooks?|text messages?|sms)$/i;

const FREE_TOOLS =
  /^(gmail|outlook|google (docs|forms|drive|calendar|workspace)|chatgpt|facebook|instagram|messenger|telegram|word|microsoft word|phone calls?|sticky notes?|calendar|virtual assistants?|va)$/i;

/** Longer descriptions of the same workarounds: "Excel spreadsheets", "paper slips", "whiteboards". */
const WORKAROUND_WORDS = /\b(spreadsheets?|excel|paper|whiteboards?|notebooks?|handwritten|manual(ly)?|by hand)\b/i;

/** Tools people normally pay for, i.e. not spreadsheets, email or other free workarounds. */
export function namedPaidTools(tools = []) {
  return (Array.isArray(tools) ? tools : []).filter((tool) => {
    const t = String(tool || '').trim();
    return t.length > 1 && !GENERIC_WORKAROUNDS.test(t) && !FREE_TOOLS.test(t) && !WORKAROUND_WORDS.test(t);
  });
}

/**
 * Mongo filter for ideas with a large paying audience. Reach only counts once the
 * evidence judge confirmed the idea: No-AI ideas get theirs from the topic alone.
 */
export function broadMarketFilter(minReach) {
  return {
    'validationScorecard.reachScore': { $gte: Math.min(10, Math.floor(minReach)) },
    'verification.status': 'supported',
  };
}

const MONEY_SPENT =
  /[$€£₹]\s?\d|\d\s?(usd|eur|gbp|inr|dollars|bucks)\b|\b(pay|pays|paid|paying|subscriptions?|bought|purchased)\b/i;

/**
 * True when the evidence shows money already being spent on this problem. Lost
 * time counts for a business (time is billable) but not for a consumer.
 */
export function hasDemandProof(idea) {
  if (namedPaidTools(idea?.incumbentTools).length > 0) return true;
  const proof = String(idea?.paymentEvidence || '').trim();
  return idea?.buyerType === 'consumer' ? MONEY_SPENT.test(proof) : Boolean(proof);
}

/** Below this monthly price a consumer app cannot afford paid advertising. */
export const CONSUMER_PRICE_NEEDING_FREE_CHANNEL = 10;

/** Lowest monthly price in a pricing text ("$39/year" → 3.25), or null when none is stated. */
export function lowestMonthlyPrice(text) {
  const prices = [
    ...String(text || '').matchAll(
      /[$€£]\s?(\d+(?:\.\d+)?)(\s*(?:\/|per|a|an|billed)?\s*(?:yr|year|yearly|annual(?:ly)?)\b)?/gi
    ),
  ]
    .map((m) => (m[2] ? Number(m[1]) / 12 : Number(m[1])))
    .filter((n) => n > 0);
  return prices.length ? Math.min(...prices) : null;
}

/** Cheap consumer apps only work when buyers can be reached for free. */
export function lacksAffordableChannel(idea) {
  if (idea?.buyerType !== 'consumer' || String(idea.firstCustomerChannel || '').trim()) return false;
  const price = lowestMonthlyPrice(idea.monetizationModel);
  return price === null || price < CONSUMER_PRICE_NEEDING_FREE_CHANNEL;
}

/** The community a post came from: the subreddit on Reddit, otherwise the site. */
export function communityKeyFromUrl(url) {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    const sub = /(^|\.)reddit\.com$/.test(host) && u.pathname.match(/^\/r\/([^/]+)/i);
    return sub ? `r/${sub[1].toLowerCase()}` : host;
  } catch {
    return null;
  }
}

/** The more cautious of two reach claims; unknown values are ignored. */
export function narrowerReach(a, b) {
  const known = [a, b].filter((r) => AUDIENCE_REACH.includes(r));
  if (known.length === 0) return null;
  return known.reduce((min, r) => (REACH_RANK[r] < REACH_RANK[min] ? r : min));
}

/**
 * 1-10 market reach, or null when the audience size is unknown.
 * Claimed audience (max 6) + separate communities (max 2) + spending proof (max 2).
 */
export function computeReachScore(idea) {
  const base = REACH_POINTS[idea?.audienceReach];
  if (base === undefined) return null;
  const communities = new Set((idea.sourceUrls || []).map(communityKeyFromUrl).filter(Boolean)).size;
  const spread = communities >= 3 ? 2 : communities === 2 ? 1 : 0;
  const paid =
    (String(idea.paymentEvidence || '').trim() ? 1 : 0) + (namedPaidTools(idea.incumbentTools).length ? 1 : 0);
  return Math.min(10, base + spread + paid);
}

/**
 * Drop ideas for a small audience, ideas where nothing shows that anyone pays, and
 * cheap consumer apps with no free way to reach buyers.
 * An unknown audience is kept (the evidence judge may still classify it).
 */
export function filterBroadPaidIdeas(ideas = []) {
  const kept = [];
  let tooNarrow = 0;
  let noDemandProof = 0;
  let noChannel = 0;
  for (const idea of ideas) {
    if (idea?.audienceReach === 'narrow') tooNarrow += 1;
    else if (!hasDemandProof(idea)) noDemandProof += 1;
    else if (lacksAffordableChannel(idea)) noChannel += 1;
    else kept.push(idea);
  }
  return { ideas: kept, tooNarrow, noDemandProof, noChannel };
}
