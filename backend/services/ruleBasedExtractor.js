import { gatherLiveCompetitorSignals } from './competitorResearchService.js';
import { scorePainSignal } from './freeSearchService.js';
import { normalizeExtractedIdeas, normalizeSimilarProducts } from './ideaNormalizer.js';
import { findCommonJob } from './industryCatalog.js';
import { communityKeyFromUrl } from './marketReachService.js';
import { hasSpendSignal, productKeyFromUrl } from './sellabilityService.js';
import { stripHtml } from './webFetchUtils.js';

const KNOWN_TOOLS = [
  'Excel',
  'Google Sheets',
  'QuickBooks',
  'Xero',
  'FreshBooks',
  'Zapier',
  'Airtable',
  'Notion',
  'HubSpot',
  'Salesforce',
  'Calendly',
  'Jobber',
  'ServiceTitan',
  'Housecall Pro',
  'Shopify',
  'WooCommerce',
  'WordPress',
  'Stripe',
  'PayPal',
  'Square',
  'WhatsApp',
  'Slack',
  'Trello',
  'Asana',
  'ClickUp',
  'Monday.com',
  'Mailchimp',
  'Klaviyo',
  'Dext',
  'DocuSign',
  'PandaDoc',
  'Wave',
  'AppFolio',
  'Buildium',
  'Mindbody',
];

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'into',
  'your',
  'their',
  'they',
  'have',
  'has',
  'are',
  'was',
  'were',
  'been',
  'will',
  'would',
  'could',
  'about',
  'just',
  'need',
  'want',
  'looking',
  'anyone',
  'using',
  'every',
  'very',
  'what',
  'when',
  'how',
  'does',
  'reddit',
  'hacker',
  'news',
  'practitioner',
  'comment',
]);

function tokenize(text) {
  return new Set(
    String(text || '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4 && !STOP_WORDS.has(w))
  );
}

function jaccard(setA, setB) {
  if (setA.size === 0 || setB.size === 0) return 0;
  let hits = 0;
  for (const w of setA) {
    if (setB.has(w)) hits += 1;
  }
  const union = setA.size + setB.size - hits;
  return union === 0 ? 0 : hits / union;
}

function cleanSnippetTitle(title = '') {
  return stripHtml(title)
    .replace(/^\[[^\]]+\]\s*/g, '')
    .replace(/^Practitioner comment in r\/[a-z0-9_]+\s*/i, '')
    .trim();
}

function extractSentences(text = '') {
  return String(text || '')
    .replace(/\s*\|\s*Top replies:.*$/i, '')
    .split(/(?<=[.!?])\s+|\s+—\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 25);
}

function extractToolsMentioned(text = '') {
  const lower = String(text || '').toLowerCase();
  const found = [];
  for (const tool of KNOWN_TOOLS) {
    const escaped = tool.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(lower)) {
      found.push(tool);
    }
  }
  if (/\bspreadsheets?\b/i.test(lower) && !found.includes('Excel')) {
    found.push('Spreadsheets');
  }
  return found.slice(0, 4);
}

function inferTargetCustomer(text = '', niche = '', industry = '') {
  if (findCommonJob(industry)?.consumer) return `People looking for help with ${niche}`;
  const combined = `${niche} ${industry} ${text}`.toLowerCase();
  if (/shopify|woocommerce|ecommerce|amazon fba|online store/i.test(combined)) {
    return 'Small Shopify & online store owners';
  }
  if (/bookkeep|receipt|tax|accounting|invoice|xero|quickbooks/i.test(combined)) {
    return 'Bookkeepers & small accounting firms';
  }
  if (/freelanc|agency|client onboarding|scope creep|webdev/i.test(combined)) {
    return 'Freelancers & small creative/dev agencies';
  }
  if (/landscaping|hvac|plumb|cleaning|detailing|contractor|quote|dispatch/i.test(combined)) {
    return 'Local service business owners & contractors';
  }
  if (/landlord|property|tenant|airbnb|rental|repair ticket/i.test(combined)) {
    return 'Independent landlords & small property managers';
  }
  if (/restaurant|cafe|bakery|catering|kitchen|shift/i.test(combined)) {
    return 'Independent restaurant, cafe & catering owners';
  }
  if (/tutor|teacher|course|student|coaching/i.test(combined)) {
    return 'Tutors, coaches & small training studios';
  }
  if (/podcast|video|creator|youtube|photo|footage/i.test(combined)) {
    return 'Independent video creators, photographers & studios';
  }
  if (/fitness|gym|yoga|trainer|waiver/i.test(combined)) {
    return 'Boutique fitness studios & personal trainers';
  }
  if (/wordpress|plugin|webflow/i.test(combined)) {
    return 'WordPress site owners & small web agencies';
  }
  if (/hr|hiring|resume|recruiting|interview/i.test(combined)) {
    return 'Small business hiring managers & HR leads';
  }
  return industry ? `Small businesses in ${industry}` : `Small business operators (${niche})`;
}

function inferProductPitch(text = '', niche = '', tools = []) {
  const lower = `${niche} ${text}`.toLowerCase();
  const isVc = /\b(vc funded|vc graveyard|y combinator|yc [sw]\d{2}|raised \$)/i.test(lower);
  const replaced = tools.length > 0 ? tools.slice(0, 2).join(' and ') : 'manual spreadsheets & email';

  if (isVc) {
    return `A focused, self-serve $29/mo "${niche}" tool built for 1-15 person teams—delivering the core daily workflow without enterprise pricing or complex setup.`;
  }
  if (/remind|chas(e|ing)|follow[- ]?up|overdue|late/i.test(lower)) {
    return `An automated client follow-up & upload portal for ${niche} that sends scheduled email/SMS reminders and replaces ${replaced}.`;
  }
  if (/quote|estimat|bid|invoic|billing|tonnage|fee/i.test(lower)) {
    return `A fast quote, job-tracking, and billing tracker for ${niche} that captures field inputs on mobile and eliminates ${replaced}.`;
  }
  if (/schedul|calendar|shift|booking|waitlist|appointment/i.test(lower)) {
    return `A simple self-serve scheduling and automated notification tool for ${niche} replacing ${replaced}.`;
  }
  if (/import|export|csv|sync|migrate|reconcil|match/i.test(lower)) {
    return `An automated data sync and validation utility for ${niche} that cleans messy imports and removes manual copy-paste from ${replaced}.`;
  }
  return `A lightweight, single-purpose web app that automates ${niche} workflows and replaces ${replaced}.`;
}

function firstSpendProof(snippets = []) {
  for (const s of snippets) {
    const sentences = extractSentences(`${s.title || ''}. ${s.content || ''}`);
    for (const sentence of sentences) {
      if (hasSpendSignal(sentence)) {
        return sentence.slice(0, 280);
      }
    }
  }
  return '';
}

function buildProblemSummary(cluster, niche) {
  const primary = cluster[0];
  const title = cleanSnippetTitle(primary.title);
  const sentences = extractSentences(primary.content).filter((s) => s.toLowerCase() !== title.toLowerCase());
  const detail = sentences.find((s) => scorePainSignal(s) >= 2) || sentences[0] || '';
  const summary = title && detail ? `${title}: ${detail}` : title || detail || `Manual workflow friction in ${niche}.`;
  return summary.slice(0, 320);
}

/**
 * Pick a concrete niche from an industry's seedTopics (or trending headlines) without calling any LLM.
 */
export function pickRuleBasedNiche({ vertical, recentAutoNiches = [], existingIdeas = [] }) {
  const used = new Set([
    ...recentAutoNiches.map((n) =>
      String(n || '')
        .toLowerCase()
        .trim()
    ),
    ...existingIdeas.map((i) =>
      String(i?.niche || '')
        .toLowerCase()
        .trim()
    ),
  ]);

  const seeds = Array.isArray(vertical?.seedTopics) ? vertical.seedTopics : [];
  const unused = seeds.filter((s) => !used.has(s.toLowerCase().trim()));
  const pool = unused.length > 0 ? unused : seeds;
  const chosen = pool[Math.floor(Math.random() * pool.length)] || vertical?.industry || 'small business workflows';

  return {
    niche: chosen,
    rationale: `Rule-based pick from ${vertical?.industry || 'industry catalog'} (0 AI tokens).`,
  };
}

/**
 * Cluster open-discussion / VC snippets deterministically and extract structured Micro-SaaS ideas
 * using zero LLM calls. Produces schema-identical ideas scored by normalizeExtractedIdeas.
 */
export function extractIdeasWithoutAi(niche, snippets = [], { industry = '', maxIdeas = 3 } = {}) {
  const openThreads = snippets.filter((s) => s?.url && productKeyFromUrl(s.url) === null);
  const ranked = [...openThreads]
    .map((s) => {
      const text = `${s.title || ''} ${s.content || ''}`;
      const eng = Math.min(4, Math.floor(Math.log10(1 + (s.engagement?.score || 0) + (s.engagement?.comments || 0))));
      return { snippet: s, tokens: tokenize(text), rankScore: scorePainSignal(text) + eng };
    })
    .filter((item) => item.rankScore >= 2)
    .sort((a, b) => b.rankScore - a.rankScore);

  const clusters = [];
  for (const entry of ranked) {
    const match = clusters.find((cl) => jaccard(entry.tokens, cl.tokens) >= 0.16 && cl.items.length < 4);
    if (match) {
      match.items.push(entry.snippet);
    } else {
      clusters.push({ tokens: entry.tokens, items: [entry.snippet] });
    }
  }

  // Prefer multi-source clusters first, then single high-signal threads.
  clusters.sort((a, b) => {
    const multiDiff = (b.items.length > 1 ? 1 : 0) - (a.items.length > 1 ? 1 : 0);
    if (multiDiff !== 0) return multiDiff;
    return (
      scorePainSignal(`${b.items[0].title} ${b.items[0].content}`) -
      scorePainSignal(`${a.items[0].title} ${a.items[0].content}`)
    );
  });

  const job = findCommonJob(industry);
  const consumer = Boolean(job?.consumer);

  const rawCandidates = clusters.slice(0, maxIdeas).map((cluster) => {
    const items = cluster.items;
    const combinedText = items.map((s) => `${s.title || ''} ${s.content || ''}`).join(' ');
    const incumbentTools = extractToolsMentioned(combinedText);
    const paymentEvidence = firstSpendProof(items);
    const painRaw = Math.min(8, Math.max(4, Math.round(scorePainSignal(combinedText) / 2)));
    const hasWorkaround = incumbentTools.length > 0 || /spreadsheet|excel|manual|zapier|va\b/i.test(combinedText);
    const hasCompetitorGap = /expensive|clunky|broken|switched from|alternative/i.test(combinedText);

    return {
      problemSummary: buildProblemSummary(items, niche),
      targetCustomer: inferTargetCustomer(combinedText, niche, industry),
      proposedMicroSaaS: consumer
        ? `A simple app for ${niche} that does one job well.`
        : inferProductPitch(combinedText, niche, incumbentTools),
      monetizationModel: consumer ? '$5/mo or $39/year' : '$29/mo flat per team (or $19–$49/mo tiered)',
      incumbentTools,
      ourAdvantageSummary:
        incumbentTools.length > 0
          ? `Unvetted thread referencing ${incumbentTools.slice(0, 2).join(' / ')}. Run AI analysis to validate positioning.`
          : `Unvetted manual workflow thread. Run AI analysis to validate positioning.`,
      revenuePotential: '',
      painFrequency: painRaw,
      workaroundProof: hasWorkaround ? Math.min(8, painRaw + 1) : 4,
      competitorWeakness: hasCompetitorGap ? 7 : 5,
      willingnessToPayScore: paymentEvidence ? Math.min(7, painRaw) : 4,
      soloBuildability: 5,
      sourceUrls: items.map((s) => s.url).slice(0, 4),
      problemType: hasCompetitorGap ? 'underserved_segment' : 'workflow_gap',
      buyerType: consumer ? 'consumer' : null,
      // The communities these posts came from are where the buyers already are.
      firstCustomerChannel: consumer
        ? [...new Set(items.map((s) => communityKeyFromUrl(s.url)).filter((c) => c?.startsWith('r/')))].join(', ')
        : '',
      audienceReach: job?.reach ?? null,
      paymentEvidence,
    };
  });

  const { ideas, rejectedNoEvidence } = normalizeExtractedIdeas(rawCandidates, niche, snippets, industry, {
    researchDepth: 'deep',
  });

  return {
    ideas: ideas.map((idea) => ({
      ...idea,
      verification: {
        status: 'unchecked',
        confidence: null,
        reason: 'Raw thread from No-AI mode (unvetted — not verified by AI)',
        sellable: null,
        sellableReason: '',
      },
    })),
    rejectedNoEvidence,
  };
}

/**
 * Derive verified similarProducts directly from App Store, WordPress, and GitHub live signals
 * without making any AI API calls.
 */
export function buildRuleBasedCompetitors(snippets = [], niche = '') {
  const products = [];
  for (const s of snippets) {
    if (s.source === 'App Store') {
      const priceMatch = s.summary.match(/Price:\s*([^|]+)/i);
      const ratingMatch = s.summary.match(/Rating:\s*([^|]+)/i);
      products.push({
        name: s.name,
        pricing: priceMatch ? priceMatch[1].trim() : 'App Store listing',
        estimatedRevenue: ratingMatch ? ratingMatch[1].trim() : 'App Store app',
        weakness: 'General mobile app — lacks focused desktop/team web automation',
        ourAdvantage: `Dedicated web workflow built specifically for ${niche}`,
        url: s.url || '',
        verification: 'live-signal',
      });
    } else if (s.source === 'WordPress Plugins') {
      const installsMatch = s.summary.match(/Active installs:\s*([^|]+)/i);
      const ratingMatch = s.summary.match(/Rating:\s*([^|]+)/i);
      products.push({
        name: s.name,
        pricing: 'WordPress plugin (Freemium)',
        estimatedRevenue: installsMatch ? `${installsMatch[1].trim()} installs` : 'WordPress plugin',
        weakness: ratingMatch
          ? `Plugin maintenance & support gaps (${ratingMatch[1].trim()})`
          : 'Tied to WordPress sites',
        ourAdvantage: 'Standalone SaaS that works with any stack without WordPress plugin conflicts',
        url: s.url || '',
        verification: 'live-signal',
      });
    } else if (s.source === 'GitHub') {
      const starsMatch = s.summary.match(/\(([\d,]+★[^)]*)\)/i);
      products.push({
        name: s.name,
        pricing: 'Open source (self-hosted)',
        estimatedRevenue: starsMatch ? `OSS (${starsMatch[1]})` : 'Open source repo',
        weakness: 'Requires developer setup, hosting, and ongoing maintenance',
        ourAdvantage: 'Zero-setup hosted SaaS ready for non-technical business owners',
        url: s.url || '',
        verification: 'live-signal',
      });
    }
    if (products.length >= 4) break;
  }
  return normalizeSimilarProducts(products).map((p, idx) => ({
    ...p,
    verification: products[idx]?.verification || 'live-signal',
  }));
}

export async function enrichIdeasWithoutAi(ideas = [], { searchEngine = 'free', signal, maxIdeas = 3 } = {}) {
  if (!Array.isArray(ideas) || ideas.length === 0 || process.env.AUTO_ENRICH_COMPETITORS === 'false') {
    return { ideas, tavilyCreditsUsed: 0 };
  }
  const includeTavily = searchEngine === 'tavily' || searchEngine === 'hybrid';
  const targets = ideas.slice(0, maxIdeas);
  let totalCredits = 0;

  const settled = await Promise.allSettled(
    targets.map(async (idea) => {
      const { snippets, tavilyCreditsUsed } = await gatherLiveCompetitorSignals(idea, {
        includeTavily,
        signal,
      });
      totalCredits += tavilyCreditsUsed || 0;
      const similarProducts = buildRuleBasedCompetitors(snippets, idea.niche);
      return {
        ...idea,
        similarProducts,
        incumbentTools:
          similarProducts.length > 0 && (!idea.incumbentTools || idea.incumbentTools.length === 0)
            ? similarProducts.map((p) => p.name).slice(0, 4)
            : idea.incumbentTools,
        competitorsResearchedAt: new Date(),
      };
    })
  );

  if (signal?.aborted) {
    const aborted = settled.find((r) => r.status === 'rejected' && r.reason?.name === 'AbortError');
    if (aborted) throw aborted.reason;
  }

  return {
    ideas: ideas.map((orig, idx) =>
      idx < targets.length && settled[idx]?.status === 'fulfilled' ? settled[idx].value : orig
    ),
    tavilyCreditsUsed: totalCredits,
  };
}
