// Typed models for the micro-SaaS factory admin API (`/api/factory`).

export type ProjectStatus = 'draft' | 'pending_publish' | 'live' | 'paused' | 'killed';
export type ProjectType = 'standalone' | 'marketplace' | 'free-tool-first';
export type ApprovalKind = 'design' | 'publish' | 'index' | 'broadcast' | 'submission' | 'spend' | 'kill' | 'graduate';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';
export type ApprovalDecision = 'approve' | 'reject';
export type LeadStatus = 'pending' | 'confirmed' | 'unsubscribed' | 'bounced' | 'complained';
export type EmailHealthState = 'ok' | 'alarm' | 'stopped';
export type EmailGateReason = 'paused' | 'health_stop' | 'daily_cap';

export const PROJECT_STATUSES: ProjectStatus[] = ['draft', 'pending_publish', 'live', 'paused', 'killed'];
export const PROJECT_TYPES: ProjectType[] = ['standalone', 'marketplace', 'free-tool-first'];
export const LEAD_STATUSES: LeadStatus[] = ['pending', 'confirmed', 'unsubscribed', 'bounced', 'complained'];

export interface FactoryStatus {
  enabled: boolean;
  domain: string;
  studioUrl: string;
}

export interface FactoryOverview {
  projects: Record<ProjectStatus, number>;
  pendingApprovals: number;
  leadsTotal: number;
  confirmedThisWeek: number;
}

export type NicheRecommendation = 'pursue' | 'needs_evidence' | 'park';

export interface NicheCriterion {
  key: string;
  label: string;
  weight: number;
  /** null when there was no data to judge this check */
  points: number | null;
  status: 'strong' | 'partial' | 'weak' | 'unknown';
  reason: string;
}

/** Gate 0 score of a starred idea, computed by the server on every read. */
export interface NicheScore {
  version: number;
  /** 0-100 over the checks that have data; null when none do */
  score: number | null;
  /** Share of the total weight that has data (0-1) */
  coverage: number;
  knownCriteria: number;
  recommendation: NicheRecommendation;
  reasons: string[];
  warnings: string[];
  criteria: NicheCriterion[];
}

export interface StarredIdea {
  _id: string;
  niche: string;
  proposedMicroSaaS: string;
  problemSummary: string;
  targetCustomer: string;
  hasProject: boolean;
  nicheScore: NicheScore;
}

export interface StarredIdeasResponse {
  ideas: StarredIdea[];
}

export interface ProjectPage {
  headline: string;
  subheadline: string;
  bullets: string[];
  ctaLabel: string;
}

export interface ProjectFunnel {
  pageviews: number;
  uniqueVisitors: number;
  signups: number;
  confirmed: number;
  /** Fraction 0-1, null when there are no visitors. */
  signupRate: number | null;
  /** Fraction 0-1, null when there are no signups. */
  confirmRate: number | null;
}

export interface FactoryProject {
  _id: string;
  ideaId: string | null;
  name: string;
  slug: string;
  type: ProjectType;
  status: ProjectStatus;
  page: ProjectPage;
  indexable: boolean;
  publishedAt: string | null;
  killedAt: string | null;
  createdAt: string;
  updatedAt: string;
  pageUrl: string;
  /** Present on list responses; may be absent on create/update responses. */
  funnel?: ProjectFunnel;
}

export interface ProjectsResponse {
  projects: FactoryProject[];
}

export interface ProjectResponse {
  project: FactoryProject;
}

export interface ProjectDetailResponse {
  project: FactoryProject;
  approvals: FactoryApproval[];
}

export interface CreateProjectRequest {
  ideaId?: string;
  name: string;
  slug?: string;
  type?: ProjectType;
  page?: ProjectPage;
}

export interface UpdateProjectRequest {
  name?: string;
  type?: ProjectType;
  page?: ProjectPage;
}

export interface ApprovalProjectRef {
  _id: string;
  name: string;
  slug: string;
  status: ProjectStatus;
  pageUrl: string;
}

export interface FactoryApproval {
  _id: string;
  projectId: string;
  project: ApprovalProjectRef | null;
  kind: ApprovalKind;
  status: ApprovalStatus;
  summary: string;
  payload: unknown;
  requestedAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
  note: string | null;
}

export interface ApprovalsResponse {
  approvals: FactoryApproval[];
}

export interface ApprovalResponse {
  approval: FactoryApproval;
}

export interface ApprovalDecisionResponse {
  approval: FactoryApproval;
  project: FactoryProject | null;
}

export interface DeleteProjectResponse {
  deleted: boolean;
}

export interface InternalLinkResponse {
  url: string;
}

export interface LeadAttribution {
  source?: string;
  medium?: string;
  campaign?: string;
  term?: string;
  content?: string;
  ref?: string;
}

export interface FactoryLead {
  _id: string;
  projectId: string;
  project: { _id: string; name: string; slug: string } | null;
  email: string;
  status: LeadStatus;
  doubleOptInAt: string | null;
  unsubscribedAt: string | null;
  attribution: LeadAttribution | null;
  referrerHost: string | null;
  country: string | null;
  isInternal: boolean;
  createdAt: string;
  consent: { version: string; givenAt: string } | null;
}

export interface LeadsQuery {
  projectId?: string;
  status?: LeadStatus;
  internal?: boolean;
  page?: number;
  limit?: number;
}

export interface LeadsResponse {
  leads: FactoryLead[];
  total: number;
  page: number;
  limit: number;
}

export interface EmailHistoryDay {
  day: string;
  sent: number;
  delivered: number;
  bounces: number;
  softBounces: number;
  complaints: number;
  deferred: number;
  failed: number;
}

export interface EmailHealthResponse {
  today: string;
  paused: boolean;
  warmup: { startDay: string | null; day: number; cap: number; sentToday: number };
  window: { days: number; sent: number; bounces: number; complaints: number };
  /** Rates are fractions 0-1 over the window. */
  health: { state: EmailHealthState; complaintRate: number; bounceRate: number; reasons: string[] };
  gate: { allowed: boolean; reason: EmailGateReason | null };
  configured: boolean;
  history: EmailHistoryDay[];
}
