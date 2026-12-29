/**
 * Everyday problems shared by most small businesses and freelancers, or by
 * millions of people at home (`consumer: true`), that they already pay to solve. Auto-Radar rotates through these so ideas
 * start from a large paying audience instead of one trade's niche problem.
 * `reach` is the audience size used when no AI is available to judge it.
 */
export const COMMON_JOBS = [
  {
    industry: 'Getting Paid & Invoicing',
    reach: 'mass',
    searchTerm: 'invoice',
    subreddits: ['smallbusiness', 'freelance', 'sweatystartup', 'agency'],
    seedTopics: ['overdue invoices', 'client deposits', 'recurring invoices', 'payment reminders', 'invoice disputes'],
  },
  {
    industry: 'Appointments & Booking',
    reach: 'mass',
    searchTerm: 'appointment',
    subreddits: ['smallbusiness', 'sweatystartup', 'Entrepreneur', 'personaltraining'],
    seedTopics: [
      'missed appointments',
      'online booking',
      'appointment reminders',
      'booking deposits',
      'class waitlists',
    ],
  },
  {
    industry: 'Leads & Sales Follow-Up',
    reach: 'mass',
    searchTerm: 'leads',
    subreddits: ['smallbusiness', 'sales', 'Entrepreneur', 'agency'],
    seedTopics: ['lead follow-up', 'missed calls', 'simple CRM', 'contact form leads', 'cold leads'],
  },
  {
    industry: 'Quotes, Proposals & Contracts',
    reach: 'mass',
    searchTerm: 'proposal',
    subreddits: ['smallbusiness', 'freelance', 'agency', 'sweatystartup'],
    seedTopics: ['quote follow-up', 'proposal templates', 'contract signing', 'scope creep', 'job estimates'],
  },
  {
    industry: 'Reviews & Reputation',
    reach: 'mass',
    searchTerm: 'reviews',
    subreddits: ['smallbusiness', 'localseo', 'sweatystartup', 'Entrepreneur'],
    seedTopics: ['Google reviews', 'review requests', 'fake reviews', 'client testimonials'],
  },
  {
    industry: 'Expenses, Receipts & Bookkeeping',
    reach: 'mass',
    searchTerm: 'bookkeeping',
    subreddits: ['smallbusiness', 'Bookkeeping', 'freelance', 'Accounting'],
    seedTopics: ['receipt tracking', 'expense reports', 'bank reconciliation', 'sales tax', 'mileage tracking'],
  },
  {
    industry: 'Customer Messages & Support',
    reach: 'mass',
    searchTerm: 'customer support',
    subreddits: ['smallbusiness', 'ecommerce', 'CustomerService', 'SaaS'],
    seedTopics: ['shared inbox', 'repeat customer questions', 'WhatsApp customers', 'support tickets', 'live chat'],
  },
  {
    industry: 'Staff Scheduling & Time Tracking',
    reach: 'mass',
    searchTerm: 'timesheet',
    subreddits: ['smallbusiness', 'restaurateur', 'sweatystartup', 'managers'],
    seedTopics: ['shift scheduling', 'employee timesheets', 'time tracking', 'leave requests', 'payroll hours'],
  },
  {
    industry: 'Hiring & Onboarding',
    reach: 'mass',
    searchTerm: 'hiring',
    subreddits: ['smallbusiness', 'humanresources', 'recruiting', 'managers'],
    seedTopics: ['applicant tracking', 'interview scheduling', 'employee onboarding', 'staff training'],
  },
  {
    industry: 'Client Projects & Approvals',
    reach: 'mass',
    searchTerm: 'client',
    subreddits: ['freelance', 'agency', 'web_design', 'consulting'],
    seedTopics: ['client onboarding', 'client approvals', 'client portal', 'document collection', 'client reports'],
  },
  {
    industry: 'Marketing, Email & Social Media',
    reach: 'mass',
    searchTerm: 'social media',
    subreddits: ['smallbusiness', 'marketing', 'socialmedia', 'Emailmarketing'],
    seedTopics: [
      'social media scheduling',
      'email newsletters',
      'content calendar',
      'marketing reports',
      'win-back emails',
    ],
  },
  {
    industry: 'Spreadsheets & Repetitive Admin',
    reach: 'mass',
    searchTerm: 'spreadsheet',
    subreddits: ['smallbusiness', 'excel', 'Entrepreneur', 'automation'],
    seedTopics: ['data entry', 'spreadsheet reports', 'PDF data entry', 'inventory spreadsheet', 'contract renewals'],
  },
  {
    industry: 'Online Selling',
    reach: 'industry',
    searchTerm: 'orders',
    subreddits: ['ecommerce', 'shopify', 'EtsySellers', 'FulfillmentByAmazon'],
    seedTopics: ['product returns', 'inventory tracking', 'abandoned carts', 'product listings', 'shipping costs'],
  },
  {
    industry: 'Home & Local Services',
    reach: 'industry',
    searchTerm: 'customers',
    subreddits: ['sweatystartup', 'smallbusiness', 'Contractor', 'CleaningService'],
    seedTopics: ['job scheduling', 'service quotes', 'recurring customers', 'crew scheduling'],
  },
  {
    industry: 'Personal Budgeting & Bills',
    reach: 'mass',
    consumer: true,
    searchTerm: 'budget app',
    subreddits: ['personalfinance', 'ynab', 'budget', 'Frugal'],
    seedTopics: ['budget app', 'subscription tracking', 'shared expenses', 'bill reminders', 'debt payoff'],
  },
  {
    industry: 'Meals & Groceries',
    reach: 'mass',
    consumer: true,
    searchTerm: 'meal planning',
    subreddits: ['mealprep', 'EatCheapAndHealthy', 'Cooking', 'MealPrepSunday'],
    seedTopics: ['meal planning', 'recipe organizer', 'grocery list', 'pantry tracking'],
  },
  {
    industry: 'Family & Household',
    reach: 'mass',
    consumer: true,
    searchTerm: 'family calendar',
    subreddits: ['Parenting', 'daddit', 'Mommit', 'organization'],
    seedTopics: ['family calendar', 'chore tracking', 'home maintenance', 'school schedules', 'coparenting schedule'],
  },
  {
    industry: 'Fitness & Habits',
    reach: 'mass',
    consumer: true,
    searchTerm: 'workout app',
    subreddits: ['fitness30plus', 'running', 'loseit', 'getdisciplined'],
    seedTopics: ['workout tracking', 'habit tracker', 'running plan', 'calorie tracking'],
  },
  {
    industry: 'Learning & Study',
    reach: 'mass',
    consumer: true,
    searchTerm: 'study app',
    subreddits: ['languagelearning', 'GetStudying', 'college', 'Anki'],
    seedTopics: ['language practice', 'flashcards app', 'exam preparation', 'lecture notes', 'study planner'],
  },
  {
    industry: 'Job Search & Career',
    reach: 'mass',
    consumer: true,
    searchTerm: 'resume',
    subreddits: ['jobs', 'resumes', 'jobsearchhacks', 'careerguidance'],
    seedTopics: ['job applications', 'resume tailoring', 'interview practice', 'cover letters'],
  },
  {
    industry: 'Personal Productivity & Files',
    reach: 'mass',
    consumer: true,
    searchTerm: 'reminder app',
    subreddits: ['productivity', 'ADHD', 'androidapps', 'iosapps'],
    seedTopics: ['photo organizing', 'reminder app', 'note taking', 'document scanning', 'screen time'],
  },
];

/** Jobs scanned this recently are skipped, so the rotation keeps moving without running dry. */
const RECENT_JOBS_TO_SKIP = 6;

/** Catalog entry for an industry label, or null when the label is not in the catalog. */
export function findCommonJob(industry) {
  const key = String(industry || '').toLowerCase();
  return COMMON_JOBS.find((j) => j.industry.toLowerCase() === key) ?? null;
}

/**
 * Trade-specific verticals, used only to find the right communities when the user
 * scans a trade by name (for example "HVAC estimating").
 *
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
 * Pick the next everyday job that has not been scanned recently.
 * @param {string[]} recentIndustries newest first
 */
export function pickNextIndustryVertical(recentIndustries = [], picker = null) {
  const recentSet = new Set(recentIndustries.slice(0, RECENT_JOBS_TO_SKIP).map((i) => i.toLowerCase()));
  const candidates = COMMON_JOBS.filter((v) => !recentSet.has(v.industry.toLowerCase()));
  const pool = candidates.length > 0 ? candidates : COMMON_JOBS;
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
  for (const v of [...COMMON_JOBS, ...INDUSTRY_VERTICALS]) {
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
