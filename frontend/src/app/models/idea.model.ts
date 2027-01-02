import type { NicheScore } from './factory.model';

export interface EvidenceQuote {
  url: string;
  quote: string;
}

export interface SimilarProduct {
  name: string;
  pricing: string;
  estimatedRevenue: string;
  weakness: string;
  ourAdvantage: string;
  url?: string;
  /** live-signal = seen in live search; site-checked = homepage responded; unverified = model memory */
  verification?: 'live-signal' | 'site-checked' | 'unverified';
}

export interface IdeaVerification {
  status: 'supported' | 'unsupported' | 'unchecked';
  confidence: number | null;
  reason: string;
  /** Would the stated buyer pay? null on older ideas or when the judge failed */
  sellable?: boolean | null;
  sellableReason?: string;
}

export interface SourceStatus {
  source: string;
  ok: boolean;
  count: number;
  error: string | null;
}

export interface FilterStats {
  rejectedNoEvidence: number;
  rejectedLowQuality: number;
  rejectedNotSellable?: number;
  rejectedTooNarrow?: number;
  rejectedNoDemand?: number;
  rejectedNoChannel?: number;
  duplicates: number;
  similarToRejected?: number;
  rejectedUnsupported: number;
  semanticDedupe: boolean;
  verification: 'done' | 'failed' | 'skipped';
  warnings: string[];
}

export interface ValidationScorecard {
  painFrequency: number;
  workaroundProof: number;
  competitorWeakness: number;
  soloBuildability: number;
  /** Sum of the five AI-assessed scores (5-50) */
  modelScore?: number;
  /** Measured from cited sources: count, platforms, engagement, recency (1-10) */
  evidenceScore?: number;
  /** Size of the paying audience (1-10); null on older ideas */
  reachScore?: number | null;
  totalScore: number;
}

export interface Idea {
  _id: string;
  niche: string;
  industry?: string;
  problemSummary: string;
  targetCustomer: string;
  proposedMicroSaaS: string;
  monetizationModel: string;
  willingnessToPayScore: number;
  problemType?: 'workflow_gap' | 'underserved_segment' | 'vendor_bug' | 'consumer_annoyance' | null;
  buyerType?: 'business' | 'professional' | 'consumer' | 'hobbyist' | null;
  /** How many people share this problem; null on older ideas */
  audienceReach?: 'mass' | 'industry' | 'narrow' | null;
  /** Other buyer groups with the same problem */
  audienceExamples?: string[];
  /** Quote from the evidence showing money or paid time already spent */
  paymentEvidence?: string;
  /** Concrete channel to reach the first 10 paying customers */
  firstCustomerChannel?: string;
  incumbentTools?: string[];
  similarProducts?: SimilarProduct[];
  ourAdvantageSummary?: string;
  revenuePotential?: string;
  competitorsResearchedAt?: string | null;
  evidenceQuotes?: EvidenceQuote[];
  validationScorecard?: ValidationScorecard;
  sourceUrls: string[];
  sourcePlatforms?: string[];
  latestEvidenceAt?: string | null;
  verification?: IdeaVerification;
  /** 0-100 match with what you star/delete/search (null until enough feedback) */
  personalFit?: number | null;
  personalFitReasons?: string[];
  researchDepth?: ResearchDepthChoice;
  signalsAnalyzedCount?: number;
  isBookmarked: boolean;
  /** Last "find more evidence" run; null when never run */
  evidenceSearch?: { at: string; checked: number; added: number } | null;
  /** Gate 0 score; only on starred ideas */
  nicheScore?: NicheScore;
  createdAt: string;
}

export type AiProviderChoice = 'auto' | 'gemini' | 'antigravity-cli';
export type SearchEngineChoice = 'free' | 'tavily' | 'hybrid' | 'vc';
export type ResearchDepthChoice = 'deep' | 'standard';
export type DiscoveryModeChoice = 'ai-dynamic' | 'watchlist';

export interface SearchEngineCapabilities {
  defaultSearchEngine: SearchEngineChoice;
  free: {
    available: boolean;
    label: string;
  };
  vc?: {
    available: boolean;
    label: string;
  };
  tavily: {
    available: boolean;
    label: string;
  };
  hybrid?: {
    available: boolean;
    label: string;
  };
}

export interface ProviderCapabilities {
  defaultProvider: AiProviderChoice;
  gemini: {
    available: boolean;
    model: string;
  };
  antigravityCli: {
    available: boolean;
    binaryPath: string | null;
    model: string;
  };
}

export interface GeminiUsage {
  provider?: string;
  model: string;
  promptTokens: number;
  outputTokens: number;
  thoughtsTokens?: number;
  totalTokens: number;
}

export interface ScanUsage {
  tavilyCredits: number;
  gemini: GeminiUsage;
}

export interface TavilyAccountUsage {
  keyUsage: number | null;
  keyLimit: number | null;
  accountPlan: string | null;
  planUsage: number | null;
  planLimit: number | null;
}

export interface TrackedUsage {
  tavilyCreditsTotal: number;
  geminiPromptTokensTotal: number;
  geminiOutputTokensTotal: number;
  geminiTotalTokensTotal: number;
  totalScans: number;
}

export interface UsageSummary {
  tracked: TrackedUsage;
  tavilyAccount: TavilyAccountUsage | null;
  providers?: ProviderCapabilities;
  searchEngines?: SearchEngineCapabilities;
}

export type ScanStage = 'preparing' | 'searching' | 'analyzing' | 'saving' | 'done';

export interface ScanProgressEvent {
  stage: ScanStage;
  percent: number;
  message: string;
  tavilyCreditsUsed?: number;
  snippetsFound?: number;
  queriesCompleted?: number;
  totalQueries?: number;
  geminiUsage?: GeminiUsage;
  sourceStatus?: SourceStatus[];
}

export interface TavilyResult {
  _id: string;
  niche: string;
  title: string;
  url: string;
  content: string;
  query: string;
  sourceEngine?: SearchEngineChoice;
  createdAt: string;
}

export interface TavilyResultsResponse {
  results: TavilyResult[];
}

export interface ResearchResponse {
  niche: string;
  snippetsAnalyzed: number;
  researchDepth?: ResearchDepthChoice;
  platformsSearched?: string[];
  platformCounts?: Record<string, number>;
  sourceStatus?: SourceStatus[];
  filterStats?: FilterStats;
  warnings?: string[];
  ideas: Idea[];
  tavilyResults?: TavilyResult[];
  providerUsed?: string;
  fallbackUsed?: boolean;
  scanUsage?: ScanUsage;
  usageSummary?: UsageSummary;
}

export interface IdeasResponse {
  ideas: Idea[];
  total?: number;
  starredTotal?: number;
  page?: number;
  limit?: number;
  totalPages?: number;
  hasMore?: boolean;
}

export interface DeleteIdeaResponse {
  deletedId: string;
  reason?: DeleteReason | null;
}

export type DeleteReason =
  'too_complex' | 'not_my_market' | 'already_solved' | 'weak_evidence' | 'too_small' | 'duplicate';

export const DELETE_REASON_OPTIONS: { value: DeleteReason; label: string }[] = [
  { value: 'too_complex', label: 'Too complex to build' },
  { value: 'not_my_market', label: 'Not my market' },
  { value: 'already_solved', label: 'Already solved' },
  { value: 'weak_evidence', label: 'Weak evidence' },
  { value: 'too_small', label: 'Market too small' },
  { value: 'duplicate', label: 'Duplicate' },
];

export type VaultSortChoice = 'newest' | 'score' | 'forYou';

export interface PreferenceMarket {
  label: string;
  score: number;
}

export interface PreferenceExample {
  niche: string;
  industry: string;
  problemSummary: string;
  proposedMicroSaaS: string;
  reason: DeleteReason | null;
}

export interface PreferenceSummary {
  active: boolean;
  labels: { positives: number; negatives: number; minNeeded: number };
  eventsCount: number;
  likedMarkets: PreferenceMarket[];
  dislikedMarkets: PreferenceMarket[];
  recentSearches: { label: string; count: number }[];
  reasonCounts: Record<DeleteReason, number>;
  reasonLabels: Record<DeleteReason, string>;
  dimensionPreferences: Record<string, number>;
  rules: string[];
  adapt: { minSolo: number | null; minEvidence: number | null };
  examples: { liked: PreferenceExample[]; disliked: PreferenceExample[] };
  personalizedIdeas: number;
  builtAt: string;
}

export interface ToggleBookmarkResponse {
  idea: Idea;
}

export interface AutoRadarStatus {
  enabled: boolean;
  discoveryMode: DiscoveryModeChoice;
  useAi?: boolean;
  /** Runs back-to-back while enabled, pausing `cooldownSeconds` between cycles. */
  continuous: boolean;
  cooldownSeconds: number;
  niches: string[];
  recentAutoNiches: string[];
  recentIndustries?: string[];
  nextNiche: string;
  provider: AiProviderChoice;
  searchEngine: SearchEngineChoice;
  isRunningNow: boolean;
  currentRunningNiche: string | null;
  lastRunAt: string | null;
  nextRunAt: string | null;
  lastNiche: string | null;
  lastIndustry?: string | null;
  lastAiRationale: string | null;
  lastStatus: string;
  lastError: string | null;
  runsCompleted: number;
}

export interface AutoRadarRunLog {
  _id: string;
  industry: string;
  niche: string;
  searchEngine: string;
  provider: string;
  snippetsFound: number;
  ideasSaved: number;
  duplicatesFiltered: number;
  tokensUsed: number;
  tavilyCredits: number;
  status: 'success' | 'skipped' | 'error' | 'stopped';
  rationale: string | null;
  error: string | null;
  filterNote?: string | null;
  createdAt: string;
}

export interface AutoRadarHistoryResponse {
  history: AutoRadarRunLog[];
}

export interface AuthStatusResponse {
  authRequired: boolean;
  authenticated: boolean;
}

export interface AuthLoginResponse {
  authRequired: boolean;
  authenticated: boolean;
  token: string | null;
}

export interface OneLinerIdea {
  _id: string;
  oneLiner: string;
  niche: string;
  industry: string;
  targetBuyer: string;
  monetizationHook: string;
  viabilityScore: number;
  whyNow: string;
  sourceIdeaCount: number;
  isBookmarked: boolean;
  createdAt: string;
}

export interface OneLinersResponse {
  oneLiners: OneLinerIdea[];
}

export interface GenerateOneLinersResponse {
  sourceIdeasAnalyzed: number;
  generatedCount: number;
  oneLiners: OneLinerIdea[];
  providerUsed?: string;
  fallbackUsed?: boolean;
  usage?: GeminiUsage;
  usageSummary?: UsageSummary;
}

export interface FindEvidenceResponse {
  idea: Idea;
  /** Posts the AI looked at */
  checked: number;
  /** Posts confirmed and saved */
  added: number;
  warnings: string[];
  usageSummary?: UsageSummary;
}

export interface ResearchCompetitorsResponse {
  idea: Idea;
  searchTerm: string;
  liveSignalsCount: number;
  unverifiedDropped?: string[];
  platformsSearched?: string[];
  providerUsed?: string;
  fallbackUsed?: boolean;
  usage?: GeminiUsage;
  usageSummary?: UsageSummary;
}
