/**
 * Relatable, globally applicable small-business, creator, e-commerce, and SaaS verticals
 * where a solo developer can understand the problem immediately and build an MVP in 2–6 weeks
 * without heavy regulatory licensing (no FAA/FDA/court-docket/enterprise-ERP traps).
 */
export const INDUSTRY_VERTICALS = [
  {
    industry: 'E-Commerce & Online Stores',
    subreddits: ['shopify', 'ecommerce', 'FulfillmentByAmazon'],
    seedTopics: ['returns workflow', 'WhatsApp orders', 'inventory alerts', 'supplier tracking'],
  },
  {
    industry: 'Freelancers & Agencies',
    subreddits: ['freelance', 'agency', 'graphic_design', 'webdev'],
    seedTopics: ['client onboarding', 'scope creep', 'client feedback', 'invoice chasing'],
  },
  {
    industry: 'Bookkeeping & Small Finance',
    subreddits: ['Bookkeeping', 'smallbusiness', 'taxpros'],
    seedTopics: ['receipt chasing', 'missing documents', 'bank matching', 'client reminders'],
  },
  {
    industry: 'Local Service Businesses',
    subreddits: ['sweatystartup', 'landscaping', 'HVAC', 'AutoDetailing'],
    seedTopics: ['quote estimates', 'job scheduling', 'review requests', 'crew timecards'],
  },
  {
    industry: 'Property & Rental Management',
    subreddits: ['PropertyManagement', 'Landlord', 'airbnb_hosts'],
    seedTopics: ['repair tickets', 'guest check-in', 'rent reminders', 'cleaner scheduling'],
  },
  {
    industry: 'Restaurants, Cafes & Bakeries',
    subreddits: ['restaurateur', 'KitchenConfidential', 'smallbusiness'],
    seedTopics: ['shift scheduling', 'food waste', 'supplier orders', 'catering quotes'],
  },
  {
    industry: 'Coaching, Tutoring & Courses',
    subreddits: ['Teachers', 'tutors', 'instructionaldesign'],
    seedTopics: ['parent updates', 'session notes', 'homework grading', 'student attendance'],
  },
  {
    industry: 'Creators, Video & Podcasts',
    subreddits: ['podcasting', 'videography', 'youtube', 'weddingphotography'],
    seedTopics: ['client proofing', 'show notes', 'sponsor tracking', 'file delivery'],
  },
  {
    industry: 'Fitness, Yoga & Wellness',
    subreddits: ['personaltraining', 'gymowners', 'yoga'],
    seedTopics: ['client check-ins', 'class waitlists', 'habit tracking', 'renewal alerts'],
  },
  {
    industry: 'WordPress & No-Code Builders',
    subreddits: ['WordPress', 'woocommerce', 'webflow'],
    seedTopics: ['broken plugins', 'form spam', 'client reports', 'uptime alerts'],
  },
  {
    industry: 'Small Team HR & Hiring',
    subreddits: ['humanresources', 'recruiting', 'smallbusiness'],
    seedTopics: ['resume screening', 'interview scheduling', 'leave requests', 'onboarding tasks'],
  },
  {
    industry: 'SaaS & Developer Tools',
    subreddits: ['SaaS', 'Entrepreneur', 'sysadmin'],
    seedTopics: ['customer onboarding', 'changelog emails', 'support tickets', 'usage alerts'],
  },
];

/**
 * Pick the next industry vertical that has not been scanned recently.
 * @param {string[]} recentIndustries
 */
export function pickNextIndustryVertical(recentIndustries = [], picker = null) {
  const recentSet = new Set(recentIndustries.map((i) => i.toLowerCase()));
  const candidates = INDUSTRY_VERTICALS.filter((v) => !recentSet.has(v.industry.toLowerCase()));
  const pool = candidates.length > 0 ? candidates : INDUSTRY_VERTICALS;
  if (typeof picker === 'function') {
    const picked = picker(pool);
    if (picked) return picked;
  }
  return pool[Math.floor(Math.random() * pool.length)];
}

/**
 * Find matching subreddits for a user-supplied niche string (if any).
 * Scores verticals by exact seed-topic phrase match or multi-token overlap
 * so generic single words like "client" don't spray across unrelated industries.
 * @param {string} niche
 * @returns {string[]}
 */
export function matchSubredditsForNiche(niche) {
  const lower = String(niche || '')
    .toLowerCase()
    .trim();
  if (!lower) return [];
  const nicheWords = new Set(
    lower.split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && w !== 'software' && w !== 'client')
  );

  const scored = [];
  for (const v of INDUSTRY_VERTICALS) {
    const exactTopicHit = v.seedTopics.some((t) => lower.includes(t.toLowerCase()));
    const verticalTokens = new Set(
      [
        ...v.industry.toLowerCase().split(/[^a-z0-9]+/),
        ...v.seedTopics
          .join(' ')
          .toLowerCase()
          .split(/[^a-z0-9]+/),
      ].filter((t) => t.length >= 4 && t !== 'software' && t !== 'client' && t !== 'small' && t !== 'team')
    );

    let tokenHits = 0;
    for (const w of nicheWords) {
      if (verticalTokens.has(w)) tokenHits += 1;
    }

    const score = (exactTopicHit ? 4 : 0) + tokenHits;
    if (exactTopicHit || tokenHits >= 2 || (nicheWords.size === 1 && tokenHits === 1)) {
      scored.push({ subreddits: v.subreddits, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const matches = new Set();
  for (const item of scored) {
    for (const sub of item.subreddits) matches.add(sub);
  }
  return [...matches].slice(0, 3);
}
