/**
 * Sellability gate: keeps ideas that a business, working professional or
 * consumer would plausibly pay for, and drops the common junk patterns:
 *  - a bug or missing feature in ONE product (only that vendor can fix it),
 *  - minor annoyances and unpaid hobbies that nobody spends money on,
 *  - ideas whose every citation is a complaint about the same single product.
 * Pure functions only, so the rules are easy to test and reason about.
 */

export const PROBLEM_TYPES = ['workflow_gap', 'underserved_segment', 'vendor_bug', 'consumer_annoyance'];
export const BUYER_TYPES = ['business', 'professional', 'consumer', 'hobbyist'];

const UNSELLABLE_PROBLEM_TYPES = new Set(['vendor_bug', 'consumer_annoyance']);
const UNSELLABLE_BUYER_TYPES = new Set(['hobbyist']);

/** Without proof that money or paid time is spent, willingness to pay is capped here. */
export const MAX_WTP_WITHOUT_PAYMENT_EVIDENCE = 5;

// Negated or rhetorical spend statements that must NOT count as proof someone pays.
const ANTI_SPEND_PATTERNS = [
  /\b(no|zero|without a|don'?t have a|lack of)\s+budget\b/i,
  /\b(why|wouldn'?t|don'?t|never|won'?t|refuse to|not willing to)\s+(?:(?:would|does|should|is)\s+)?(?:(?:anyone|someone|we|i|they|you)\s+)?(?:even\s+)?pay\b/i,
  /\bnot worth paying\b/i,
  /\bno one (would|will|is going to) pay\b/i,
  /\b(want|wants|looking for)\s+(a\s+)?free\b/i,
];

// What counts as proof of spending: money, substantial/recurring time, paid help, or lost business.
const SPEND_PATTERNS = [
  // explicit money amounts
  /[$€£₹]\s?\d/,
  /\d\s?(usd|eur|gbp|inr|dollars|bucks)\b/i,
  /\d+\s?k\s?\/\s?(mo|month|yr|year)\b/i,
  // explicit spend / billing terms (avoids bare "pay", "price", "cost", "budget", "employees")
  /\b(pay|pays|paid|paying)\s+(\$|€|£|₹|\d|for|monthly|yearly|annually|per|around|about|over|more|extra|someone|a\s+va|va|contractors?|freelancers?|bookkeepers?|agencies)\b/i,
  // first-person payment for something named: "we pay our staff to…", "I pay Zapier"
  /\b(i|we)(\s+(currently|already|still|also)|'m|'re|\s+am|\s+are)?\s+(pay|paid|paying)\s+(?!attention\b|off\b|the price\b|close\b|respect)/i,
  /\b(costs?|costing)\s+(\$|€|£|₹|\d|us|me|them|a\s+lot|hundreds|thousands)\b/i,
  /\b(priced|pricing)\s+(at|starts?|around|\$|€|£|₹|\d|out|too\s+high)\b/i,
  // not "invoice", "billing" or "refund": for those topics they name the problem, not spending
  /\b(subscriptions?|retainer|billed (us|me))\b/i,
  // substantial or recurring measured time (excludes casual "took 5 minutes")
  /\b\d+(\.\d+)?\s*\+?\s*(hours?|hrs?)\b/i,
  /\b(hours|days)\s+(a|per|every|each)\s+(day|week|month)\b/i,
  /\b\d+\s*\+?\s*(days?|weeks?)\s+(every|per|each|a)\s*(week|month|quarter|year)\b/i,
  // paid help
  /\b(va|virtual assistants?|hire|hired|hiring|contractors?|freelancers?|bookkeepers?)\b/i,
  // lost business
  /\b(lost|losing|lose|loses)\s+(clients?|customers?|deals?|sales|money|revenue|business|jobs?|bookings?)\b/i,
];

const GROUNDING_STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'into',
  'just',
  'very',
  'they',
  'their',
  'them',
  'have',
  'has',
  'had',
  'are',
  'was',
  'were',
  'been',
  'about',
  'every',
  'each',
  'per',
  'our',
  'your',
  'more',
  'than',
  'some',
  'much',
  'many',
  'only',
  'also',
  'who',
  'what',
  'when',
  'where',
  'still',
]);

/**
 * True when a "proof they pay" quote actually mentions money, substantial/recurring
 * time, paid help or lost business (and is not negated/rhetorical).
 */
export function hasSpendSignal(text) {
  const s = String(text || '').trim();
  if (!s) return false;
  // Judge clause by clause, so "I pay $400 a month, but have no budget for more" still counts.
  return s
    .split(/[.,;!?](?=\s|$)|\b(?:but|and|so|because|although)\b/i)
    .some(
      (clause) => SPEND_PATTERNS.some((re) => re.test(clause)) && !ANTI_SPEND_PATTERNS.some((re) => re.test(clause))
    );
}

const NUMBER_WORDS = {
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  ten: '10',
  twelve: '12',
  twenty: '20',
};

/** Whole numbers mentioned in a text ("1,200" → "1200", "five" → "5", "2k" → "2000"). */
function numbersIn(text) {
  const digits = [...text.replace(/(\d),(?=\d{3}\b)/g, '$1').matchAll(/\d+(?:\.\d+)?(k\b)?/g)].map((m) =>
    String(m[1] ? parseFloat(m[0]) * 1000 : parseFloat(m[0]))
  );
  const words = (text.match(/[a-z]+/g) || []).map((w) => NUMBER_WORDS[w]).filter(Boolean);
  return { digits, all: new Set([...digits, ...words]) };
}

/**
 * True when a short extracted claim (such as paymentEvidence) is actually grounded
 * in the cited snippet corpus — preventing invented prices or hours.
 */
export function isGroundedInText(claim, corpus) {
  const cleanClaim = String(claim || '')
    .toLowerCase()
    .trim();
  const cleanCorpus = String(corpus || '')
    .toLowerCase()
    .trim();
  if (!cleanClaim || !cleanCorpus) return false;
  if (cleanCorpus.includes(cleanClaim)) return true;

  // Every number in the claim ("$49", "5 hours") must appear in the source as a whole number.
  const inCorpus = numbersIn(cleanCorpus).all;
  if (!numbersIn(cleanClaim).digits.every((n) => inCorpus.has(n))) return false;

  const tokens = cleanClaim.split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !GROUNDING_STOP_WORDS.has(w));
  if (tokens.length === 0) return false;

  const hits = tokens.filter((t) => cleanCorpus.includes(t)).length;
  return hits / tokens.length >= 0.5;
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
          : 'A minor annoyance people would not pay to fix',
    };
  }
  if (UNSELLABLE_BUYER_TYPES.has(idea?.buyerType)) {
    return { sellable: false, reason: `Buyer is a ${idea.buyerType}, who is unlikely to pay` };
  }
  if (evidenceIsSingleProduct(idea?.sourceUrls)) {
    return { sellable: false, reason: 'All evidence is complaints about one existing product' };
  }
  // Consumers discuss paid apps mostly in app reviews, so reviews of two or more
  // different products are enough for a consumer idea.
  if (idea?.buyerType !== 'consumer' && evidenceIsProductReviewOnly(idea?.sourceUrls)) {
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
