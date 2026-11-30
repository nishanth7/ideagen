export interface Idea {
  _id: string;
  niche: string;
  problemSummary: string;
  targetCustomer: string;
  proposedMicroSaaS: string;
  monetizationModel: string;
  willingnessToPayScore: number;
  sourceUrls: string[];
  isBookmarked: boolean;
  createdAt: string;
}

export type AiProviderChoice = 'auto' | 'gemini' | 'antigravity-cli';
export type SearchEngineChoice = 'free' | 'tavily';
export type DiscoveryModeChoice = 'ai-dynamic' | 'watchlist';

export interface SearchEngineCapabilities {
  defaultSearchEngine: SearchEngineChoice;
  free: {
    available: boolean;
    label: string;
  };
  tavily: {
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
  ideas: Idea[];
  tavilyResults?: TavilyResult[];
  providerUsed?: string;
  fallbackUsed?: boolean;
  scanUsage?: ScanUsage;
  usageSummary?: UsageSummary;
}

export interface IdeasResponse {
  ideas: Idea[];
}

export interface DeleteIdeaResponse {
  deletedId: string;
}

export interface ToggleBookmarkResponse {
  idea: Idea;
}

export interface AutoRadarStatus {
  enabled: boolean;
  discoveryMode: DiscoveryModeChoice;
  intervalMinutes: number;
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
