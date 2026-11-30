/**
 * Diverse real-world B2B and practitioner verticals with mapped Reddit communities
 * so Auto-Radar rotates across distinct industries instead of repeating one sector.
 */
export const INDUSTRY_VERTICALS = [
  {
    industry: 'Accounting & Bookkeeping',
    subreddits: ['Bookkeeping', 'Accounting', 'taxpros'],
    seedTopics: ['client onboarding', 'receipt reconciliation', 'tax workflow', 'month end close'],
  },
  {
    industry: 'Construction & Trades',
    subreddits: ['Construction', 'HVAC', 'Plumbing', 'electricians'],
    seedTopics: ['job estimating', 'change orders', 'field scheduling', 'subcontractor paperwork'],
  },
  {
    industry: 'Property & Real Estate Ops',
    subreddits: ['PropertyManagement', 'Landlord', 'RealEstateTechnology'],
    seedTopics: ['maintenance requests', 'lease renewals', 'tenant screening', 'vendor invoices'],
  },
  {
    industry: 'Healthcare & Clinics',
    subreddits: ['Dentistry', 'Veterinary', 'physicaltherapy', 'optometry'],
    seedTopics: ['patient intake', 'insurance verification', 'appointment no-shows', 'charting notes'],
  },
  {
    industry: 'Hospitality & Restaurants',
    subreddits: ['restaurateur', 'KitchenConfidential', 'barowners'],
    seedTopics: ['food inventory', 'shift scheduling', 'vendor ordering', 'catering quotes'],
  },
  {
    industry: 'Logistics & Freight',
    subreddits: ['freightbrokers', 'logistics', 'supplychain'],
    seedTopics: ['carrier onboarding', 'detention billing', 'load tracking', 'customs paperwork'],
  },
  {
    industry: 'E-Commerce & Retail',
    subreddits: ['shopify', 'ecommerce', 'FulfillmentByAmazon'],
    seedTopics: ['returns handling', 'inventory forecasting', 'WhatsApp orders', 'supplier POs'],
  },
  {
    industry: 'IT & Managed Services',
    subreddits: ['msp', 'sysadmin', 'networking'],
    seedTopics: ['client documentation', 'alert fatigue', 'patch reporting', 'license tracking'],
  },
  {
    industry: 'Manufacturing & Warehouse',
    subreddits: ['manufacturing', 'Warehouse', 'qualityassurance'],
    seedTopics: ['shop floor tracking', 'quality inspection', 'BOM spreadsheets', 'preventive maintenance'],
  },
  {
    industry: 'Legal & Paralegal Ops',
    subreddits: ['LawFirm', 'paralegal', 'smallbusiness'],
    seedTopics: ['client document collection', 'court deadlines', 'retainer billing', 'intake forms'],
  },
  {
    industry: 'Creative Studios & Agencies',
    subreddits: ['freelance', 'videography', 'weddingphotography'],
    seedTopics: ['client proofing', 'scope creep', 'project handoff', 'proposal followups'],
  },
  {
    industry: 'HR, Payroll & Recruiting',
    subreddits: ['humanresources', 'recruiting', 'payroll'],
    seedTopics: ['candidate screening', 'employee onboarding', 'timesheet approvals', 'compliance training'],
  },
  {
    industry: 'Auto Repair & Fleet',
    subreddits: ['MechanicAdvice', 'AutoDetailing', 'smallbusiness'],
    seedTopics: ['repair estimates', 'parts ordering', 'inspection photos', 'fleet maintenance'],
  },
  {
    industry: 'Education & Tutoring',
    subreddits: ['Teachers', 'tutors', 'instructionaldesign'],
    seedTopics: ['parent updates', 'rubric grading', 'lesson scheduling', 'student progress'],
  },
  {
    industry: 'Fitness & Wellness Studios',
    subreddits: ['personaltraining', 'gymowners', 'yoga'],
    seedTopics: ['member retention', 'class waitlists', 'client check-ins', 'trainer payouts'],
  },
  {
    industry: 'Landscaping & Field Services',
    subreddits: ['landscaping', 'lawncare', 'arborists'],
    seedTopics: ['route scheduling', 'seasonal contracts', 'crew timecards', 'property quotes'],
  },
];

/**
 * Pick the next industry vertical that has not been scanned recently.
 * @param {string[]} recentIndustries
 */
export function pickNextIndustryVertical(recentIndustries = []) {
  const recentSet = new Set(recentIndustries.map((i) => i.toLowerCase()));
  const candidates = INDUSTRY_VERTICALS.filter(
    (v) => !recentSet.has(v.industry.toLowerCase())
  );
  const pool = candidates.length > 0 ? candidates : INDUSTRY_VERTICALS;
  return pool[Math.floor(Math.random() * pool.length)];
}

/**
 * Find matching subreddits for a user-supplied niche string (if any).
 * @param {string} niche
 * @returns {string[]}
 */
export function matchSubredditsForNiche(niche) {
  const lower = String(niche || '').toLowerCase();
  const matches = new Set();

  for (const v of INDUSTRY_VERTICALS) {
    const tokens = [
      ...v.industry.toLowerCase().split(/[^a-z0-9]+/),
      ...v.seedTopics.join(' ').toLowerCase().split(/[^a-z0-9]+/),
    ].filter((t) => t.length >= 4);

    if (tokens.some((t) => lower.includes(t))) {
      for (const sub of v.subreddits) matches.add(sub);
    }
  }

  return [...matches].slice(0, 3);
}
