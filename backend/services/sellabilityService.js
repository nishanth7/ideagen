/**
 * Sellability gate: keeps ideas that a business or working professional would
 * plausibly pay for, and drops the common junk patterns:
 *  - a bug or missing feature in ONE product (only that vendor can fix it),
 *  - consumer or hobby annoyances with no budget behind them,
 *  - ideas whose every citation is a complaint about the same single product.
 * Pure functions only, so the rules are easy to test and reason about.
 */

export const PROBLEM_TYPES = ['workflow_gap', 'underserved_segment', 'vendor_bug', 'consumer_annoyance'];
export const BUYER_TYPES = ['business', 'professional', 'consumer', 'hobbyist'];

const UNSELLABLE_PROBLEM_TYPES = new Set(['vendor_bug', 'consumer_annoyance']);
const UNSELLABLE_BUYER_TYPES = new Set(['consumer', 'hobbyist']);

/** Without proof that money or paid time is spent, willingness to pay is capped here. */
export const MAX_WTP_WITHOUT_PAYMENT_EVIDENCE = 5;

// What counts as proof of spending: money, measured time, paid help, or lost business.
const SPEND_PATTERNS = [
  // money: "$40", "€9/mo", "300 dollars", "2k/month", pay/price/fee words
  /[$€£₹]\s?\d/,
  /\d\s?(usd|eur|gbp|inr|dollars|bucks)\b/i,
  /\d+\s?k\s?\/\s?(mo|month|yr|year)\b/i,
  /\b(pay|pays|paid|paying|price|priced|pricing|subscription|fees?|costs?|costing|invoices?|budget|revenue|refunds?)\b/i,
  // measured time: "6 hours", "2+ days", "hours every week"
  /\b\d+(\.\d+)?\s*\+?\s*(hours?|hrs?|days?|minutes?|mins?|weeks?)\b/i,
  /\b(hours|days)\s+(a|per|every|each)\s+(day|week|month)\b/i,
  // paid help
  /\b(va|virtual assistants?|hire|hired|hiring|contractors?|freelancers?|bookkeepers?|staff|employees?|assistants?)\b/i,
  // lost business
  /\b(lost|losing|lose|loses)\s+(clients?|customers?|deals?|sales|money|revenue|business|jobs?|bookings?)\b/i,
];

/**
 * True when a "proof they pay" quote actually mentions money, measured time,
 * paid help or lost business. Vague effort ("this is hard work") does not count.
 */
export function hasSpendSignal(text) {
  const s = String(text || '');
  return s.trim().length > 0 && SPEND_PATTERNS.some((re) => re.test(s));
}

export function normalizeEnum(value, allowed) {
  const v = String(value || '')
    .trim()
    .toLowerCase();
  return allowed.includes(v) ? v : null;
}

/**
 * Identify the single product a URL is a complaint about (an app's reviews, a
 * repo's issues, a WordPress plugin's support forum). Null for open discussions
 * (Reddit, HN, StackExchange) that are not tied to one product.
 */
export function productKeyFromUrl(url) {
  let u;
  try {
    u = new URL(String(url || ''));
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^www\./, '').toLowerCase();
  const parts = u.pathname.split('/').filter(Boolean);

  if (host === 'apps.apple.com') {
    const id = parts.find((p) => /^id\d+$/.test(p));
    return id ? `appstore:${id}` : null;
  }
  if (host === 'play.google.com') {
    const id = u.searchParams.get('id');
    return id ? `play:${id}` : null;
  }
  if (host === 'github.com' && parts.length >= 2) {
    return `github:${parts[0].toLowerCase()}/${parts[1].toLowerCase()}`;
  }
  if (host === 'wordpress.org') {
    // /plugins/<slug>/ and /support/plugin/<slug>/
    const i = parts.findIndex((p) => p === 'plugins' || p === 'plugin');
    return i >= 0 && parts[i + 1] ? `wp:${parts[i + 1].toLowerCase()}` : null;
  }
  return null;
}

/**
 * True when every cited URL is a complaint about the same one product. Such
 * evidence shows that product has a flaw, not that a market wants a new tool.
 */
export function evidenceIsSingleProduct(sourceUrls = []) {
  if (!Array.isArray(sourceUrls) || sourceUrls.length === 0) return false;
  const keys = sourceUrls.map(productKeyFromUrl);
  if (keys.some((k) => k === null)) return false;
  return new Set(keys).size === 1;
}

/**
 * True when every cited URL is an app-store review, repo issue, or plugin forum
 * with zero open business-workflow discussion (Reddit, HN, StackExchange, VC, Web).
 */
export function evidenceIsProductReviewOnly(sourceUrls = []) {
  if (!Array.isArray(sourceUrls) || sourceUrls.length === 0) return false;
  return sourceUrls.every((url) => productKeyFromUrl(url) !== null);
}

/**
 * @returns {{ sellable: boolean, reason: string }}
 */
export function assessSellability(idea) {
  if (UNSELLABLE_PROBLEM_TYPES.has(idea?.problemType)) {
    return {
      sellable: false,
      reason:
        idea.problemType === 'vendor_bug'
          ? 'A flaw in one product that its own vendor should fix'
          : 'A personal annoyance with no business budget behind it',
    };
  }
  if (UNSELLABLE_BUYER_TYPES.has(idea?.buyerType)) {
    return { sellable: false, reason: `Buyer is a ${idea.buyerType}, not a business or working professional` };
  }
  if (evidenceIsSingleProduct(idea?.sourceUrls)) {
    return { sellable: false, reason: 'All evidence is complaints about one existing product' };
  }
  if (evidenceIsProductReviewOnly(idea?.sourceUrls)) {
    return {
      sellable: false,
      reason: 'Evidence only cites app reviews or issue trackers; needs an open workflow discussion',
    };
  }
  return { sellable: true, reason: '' };
}

/**
 * Split ideas into sellable and rejected.
 * @returns {{ ideas: Array, rejected: number, reasons: string[] }}
 */
export function filterSellableIdeas(ideas = []) {
  const kept = [];
  const reasons = [];
  for (const idea of ideas) {
    const verdict = assessSellability(idea);
    if (verdict.sellable) kept.push(idea);
    else reasons.push(verdict.reason);
  }
  return { ideas: kept, rejected: reasons.length, reasons };
}
