import { Injectable, computed, inject, signal } from '@angular/core';
import {
  AiProviderChoice,
  AutoRadarRunLog,
  AutoRadarStatus,
  DELETE_REASON_OPTIONS,
  DeleteReason,
  DiscoveryModeChoice,
  Idea,
  OneLinerIdea,
  PreferenceSummary,
  ResearchDepthChoice,
  ScanProgressEvent,
  ScanUsage,
  SearchEngineChoice,
  TavilyResult,
  UsageSummary,
  VaultSortChoice,
} from '../models/idea.model';
import { IdeaService } from './idea.service';

export type IdeaScope = 'all' | 'starred';
export type LayoutMode = 'grid' | 'list' | 'table';

export interface Toast {
  id: number;
  kind: 'success' | 'error' | 'info';
  text: string;
}

/**
 * Single source of truth for the workspace. Every routed page reads and
 * mutates state through this store, so navigating between pages never loses
 * a running scan, filters, or loaded data.
 */
/** Ideas at or above this reach have a large audience and some sign that people already pay. */
const BROAD_MARKET_MIN_REACH = 5;

@Injectable({ providedIn: 'root' })
export class WorkspaceStore {
  private readonly api = inject(IdeaService);

  readonly quickNiches = [
    'Overdue invoices',
    'Missed appointments',
    'Lead follow-up',
    'Google reviews',
    'Receipt tracking',
    'Budget app',
    'Meal planning',
  ];

  readonly searchEngineOptions: { id: SearchEngineChoice; label: string; hint: string }[] = [
    { id: 'free', label: 'Free Web', hint: '6 platforms · 0 credits' },
    { id: 'vc', label: 'VC & Angel', hint: 'YC · Launch HN · TC · Crunchbase' },
    { id: 'tavily', label: 'Tavily', hint: 'Web + G2/Capterra' },
    { id: 'hybrid', label: 'Hybrid', hint: 'Free + VC + Tavily' },
  ];

  readonly researchDepthOptions: { id: ResearchDepthChoice; label: string; hint: string }[] = [
    { id: 'deep', label: 'Deep', hint: 'Replies + up to 28 signals' },
    { id: 'standard', label: 'Fast', hint: 'Core sources · ~14 signals' },
  ];

  readonly providerOptions: { id: AiProviderChoice; label: string }[] = [
    { id: 'auto', label: 'Auto (fallback)' },
    { id: 'gemini', label: 'Gemini API' },
    { id: 'antigravity-cli', label: 'Antigravity CLI' },
  ];

  readonly scoreFilterOptions = [
    { value: 0, label: 'Any' },
    { value: 7, label: '7+' },
    { value: 8, label: '8+' },
    { value: 9, label: '9+' },
  ];

  readonly deleteReasonOptions = DELETE_REASON_OPTIONS;

  // ---- Auth ----
  readonly authChecking = signal(true);
  readonly authRequired = signal(false);
  readonly authenticated = signal(false);
  readonly authError = signal<string | null>(null);
  readonly isUnlocking = signal(false);

  // ---- Ideas vault ----
  readonly ideaScope = signal<IdeaScope>('all');
  readonly ideas = signal<Idea[]>([]);
  readonly totalIdeasCount = signal(0);
  readonly allIdeasCount = signal(0);
  readonly starredTotalCount = signal(0);
  readonly ideasPage = signal(1);
  readonly hasMoreIdeas = signal(false);
  readonly isLoadingList = signal(false);
  readonly isLoadingMore = signal(false);
  /** Show only ideas with a large paying audience (All ideas page; starred ideas always show). */
  readonly vaultBroadOnly = signal(true);
  readonly vaultSearch = signal('');
  readonly vaultMinScore = signal(0);
  readonly vaultVerifiedOnly = signal(false);
  readonly vaultHasPaymentProof = signal(false);
  readonly vaultMinSources = signal(0);
  readonly vaultSort = signal<VaultSortChoice>('score');
  readonly hasActiveVaultFilters = computed(
    () =>
      Boolean(this.vaultSearch()) ||
      this.vaultMinScore() > 0 ||
      this.vaultVerifiedOnly() ||
      this.vaultHasPaymentProof() ||
      this.vaultMinSources() >= 2
  );
  readonly expandedTableIdeaId = signal<string | null>(null);
  readonly layoutMode = signal<LayoutMode>(this.readLayout());
  /** True on phone-sized screens, where wide tables fall back to cards. */
  readonly isCompact = signal(this.watchCompact());
  readonly effectiveLayout = computed<LayoutMode>(() =>
    this.isCompact() && this.layoutMode() === 'table' ? 'grid' : this.layoutMode()
  );
  readonly topIdeas = signal<Idea[]>([]);
  private ideasLoadedScope: IdeaScope | null = null;

  // ---- Busy flags ----
  readonly busyIds = signal<Set<string>>(new Set());
  readonly researchingIds = signal<Set<string>>(new Set());
  /** Running evidence searches: idea id → current step. */
  readonly evidenceProgress = signal<Record<string, string | undefined>>({});

  // ---- Delete dialog / learning ----
  readonly pendingDeleteId = signal<string | null>(null);
  readonly pendingDeleteIdea = computed(() => {
    const id = this.pendingDeleteId();
    if (!id) return null;
    return (
      this.ideas().find((i) => i._id === id) ??
      this.topIdeas().find((i) => i._id === id) ??
      this.lastScanIdeas().find((i) => i._id === id) ??
      null
    );
  });
  readonly preferences = signal<PreferenceSummary | null>(null);
  readonly learningBusy = signal(false);
  private preferencesRefreshTimer: ReturnType<typeof setTimeout> | null = null;

  // ---- Scanning ----
  readonly nicheQuery = signal('');
  readonly isScanning = signal(false);
  readonly scanProgress = signal<ScanProgressEvent | null>(null);
  readonly lastScanUsage = signal<ScanUsage | null>(null);
  readonly lastScanIdeas = signal<Idea[]>([]);
  readonly lastScanSummary = signal<string | null>(null);
  readonly lastScanNiche = signal<string | null>(null);
  readonly selectedProvider = signal<AiProviderChoice>('auto');
  readonly selectedSearchEngine = signal<SearchEngineChoice>('free');
  readonly selectedDepth = signal<ResearchDepthChoice>('deep');
  private providerManuallyPicked = false;
  private searchEngineManuallyPicked = false;
  private stopStreamFn: (() => void) | null = null;

  // ---- Usage ----
  readonly usageSummary = signal<UsageSummary | null>(null);
  readonly tavilyAccountText = computed(() => {
    const acct = this.usageSummary()?.tavilyAccount;
    if (!acct) return null;
    if (acct.keyUsage !== null && acct.keyLimit !== null) {
      return `${acct.keyUsage.toLocaleString()} / ${acct.keyLimit.toLocaleString()} key limit`;
    }
    if (acct.planUsage !== null && acct.planLimit !== null) {
      return `${acct.planUsage.toLocaleString()} / ${acct.planLimit.toLocaleString()} plan`;
    }
    return null;
  });

  // ---- Search threads ----
  readonly tavilyResults = signal<TavilyResult[]>([]);
  readonly threadSearch = signal('');

  // ---- One-liners ----
  readonly oneLiners = signal<OneLinerIdea[]>([]);
  readonly oneLinerSearch = signal('');
  readonly oneLinerFocus = signal('');
  readonly oneLinerStarredOnly = signal(false);
  readonly isGeneratingOneLiners = signal(false);

  // ---- Auto-Radar ----
  readonly autoRadar = signal<AutoRadarStatus | null>(null);
  readonly isTogglingAuto = signal(false);
  readonly newWatchlistNiche = signal('');
  readonly autoRadarHistory = signal<AutoRadarRunLog[]>([]);
  readonly isLoadingHistory = signal(false);
  private historyWanted = false;
  private autoPollTimer: ReturnType<typeof setInterval> | null = null;
  private lastKnownAutoRuns = 0;
  private wasAutoRunning = false;

  // ---- Notifications ----
  readonly toasts = signal<Toast[]>([]);
  private toastSeq = 0;

  private searchDebounce: ReturnType<typeof setTimeout> | null = null;

  // =========================================================================
  // Notifications
  // =========================================================================

  notify(text: string, kind: Toast['kind'] = 'success', ttlMs = kind === 'error' ? 9000 : 6000): void {
    const id = ++this.toastSeq;
    this.toasts.update((list) => [...list.slice(-3), { id, kind, text }]);
    setTimeout(() => this.dismissToast(id), ttlMs);
  }

  error(err: unknown, fallback: string): void {
    const message = (err as { error?: { error?: string } })?.error?.error || fallback;
    this.notify(message, 'error');
  }

  dismissToast(id: number): void {
    this.toasts.update((list) => list.filter((t) => t.id !== id));
  }

  // =========================================================================
  // Auth & bootstrap
  // =========================================================================

  checkAuthAndBootstrap(): void {
    this.authChecking.set(true);
    this.api.getAuthStatus().subscribe({
      next: (status) => {
        this.authChecking.set(false);
        this.authRequired.set(status.authRequired);
        this.authenticated.set(status.authenticated);
        if (status.authenticated) this.loadWorkspaceData();
      },
      error: () => {
        this.authChecking.set(false);
        this.authenticated.set(true);
        this.loadWorkspaceData();
      },
    });
  }

  unlock(passcode: string, onDone?: () => void): void {
    if (!passcode || this.isUnlocking()) return;
    this.isUnlocking.set(true);
    this.authError.set(null);
    this.api.loginWithPasscode(passcode).subscribe({
      next: (res) => {
        this.isUnlocking.set(false);
        if (res.token) this.api.saveAuthToken(res.token);
        this.authenticated.set(true);
        this.loadWorkspaceData();
        onDone?.();
      },
      error: (err) => {
        this.isUnlocking.set(false);
        this.authError.set(err?.error?.error || 'Invalid passcode.');
      },
    });
  }

  lock(): void {
    this.api.saveAuthToken(null);
    this.stopAutoPolling();
    this.authenticated.set(false);
    this.ideas.set([]);
    this.topIdeas.set([]);
    this.tavilyResults.set([]);
    this.ideasLoadedScope = null;
  }

  private loadWorkspaceData(): void {
    this.loadCounts();
    this.loadTopIdeas();
    this.loadOneLiners();
    this.loadTavilyResults();
    this.loadUsage();
    this.loadAutoRadar();
    this.loadPreferences();
  }

  /** Cheap request just to fill sidebar/dashboard counters. */
  loadCounts(): void {
    this.api.getIdeas({ page: 1, limit: 1 }).subscribe({
      next: (res) => {
        this.allIdeasCount.set(typeof res.total === 'number' ? res.total : res.ideas.length);
        if (typeof res.starredTotal === 'number') this.starredTotalCount.set(res.starredTotal);
      },
      error: (err) => {
        if (err?.status === 401) this.lock();
      },
    });
  }

  loadTopIdeas(): void {
    const sort: VaultSortChoice = this.preferences()?.active ? 'forYou' : 'score';
    this.api.getIdeas({ page: 1, limit: 6, sort, minReach: BROAD_MARKET_MIN_REACH }).subscribe({
      next: (res) => {
        if (res.ideas.length > 0) {
          this.topIdeas.set(res.ideas);
          return;
        }
        // Nothing scored for reach yet: fall back to the best older ideas.
        this.api.getIdeas({ page: 1, limit: 6, sort }).subscribe({
          next: (all) => this.topIdeas.set(all.ideas),
          error: () => {},
        });
      },
      error: () => {},
    });
  }

  // =========================================================================
  // Ideas vault
  // =========================================================================

  /** Called by the Ideas / Starred pages on enter. */
  enterIdeaScope(scope: IdeaScope): void {
    const changed = this.ideaScope() !== scope;
    this.ideaScope.set(scope);
    if (changed || this.ideasLoadedScope !== scope) {
      this.expandedTableIdeaId.set(null);
      this.loadIdeas(true);
    }
  }

  loadIdeas(resetPage = true): void {
    if (resetPage) {
      this.isLoadingList.set(true);
    } else {
      this.isLoadingMore.set(true);
    }
    const scope = this.ideaScope();
    const pageToFetch = resetPage ? 1 : this.ideasPage() + 1;
    const broadOnly = scope === 'all' && this.vaultBroadOnly();

    this.api
      .getIdeas({
        bookmarked: scope === 'starred',
        q: this.vaultSearch(),
        minScore: this.vaultMinScore(),
        minReach: broadOnly ? BROAD_MARKET_MIN_REACH : 0,
        verified: this.vaultVerifiedOnly(),
        hasPaymentProof: this.vaultHasPaymentProof(),
        minSources: this.vaultMinSources(),
        sort: this.vaultSort(),
        page: pageToFetch,
        limit: 24,
      })
      .subscribe({
        next: (res) => {
          if (this.ideaScope() !== scope) return; // user switched pages mid-request
          this.isLoadingList.set(false);
          this.isLoadingMore.set(false);
          this.ideasLoadedScope = scope;
          this.ideasPage.set(res.page ?? pageToFetch);
          this.hasMoreIdeas.set(Boolean(res.hasMore));
          this.totalIdeasCount.set(typeof res.total === 'number' ? res.total : res.ideas.length);
          if (typeof res.starredTotal === 'number') this.starredTotalCount.set(res.starredTotal);
          if (scope === 'all' && !broadOnly && !this.hasActiveVaultFilters() && typeof res.total === 'number') {
            this.allIdeasCount.set(res.total);
          }
          this.ideas.update((current) => (resetPage ? res.ideas : [...current, ...res.ideas]));
        },
        error: (err) => {
          this.isLoadingList.set(false);
          this.isLoadingMore.set(false);
          if (err?.status === 401) {
            this.lock();
            return;
          }
          this.error(err, 'Could not reach the backend API (/api). Make sure the server is running.');
        },
      });
  }

  loadMoreIdeas(): void {
    if (!this.hasMoreIdeas() || this.isLoadingMore()) return;
    this.loadIdeas(false);
  }

  onVaultSearchChange(query: string): void {
    this.vaultSearch.set(query);
    this.debounce(() => this.loadIdeas(true));
  }

  setBroadOnly(broadOnly: boolean): void {
    if (this.vaultBroadOnly() === broadOnly) return;
    this.vaultBroadOnly.set(broadOnly);
    this.loadIdeas(true);
  }

  setMinScore(score: number): void {
    this.vaultMinScore.set(score);
    this.loadIdeas(true);
  }

  toggleVerifiedOnly(): void {
    this.vaultVerifiedOnly.update((v) => !v);
    this.loadIdeas(true);
  }

  toggleHasPaymentProof(): void {
    this.vaultHasPaymentProof.update((v) => !v);
    this.loadIdeas(true);
  }

  toggleMultiSourceOnly(): void {
    this.vaultMinSources.update((v) => (v >= 2 ? 0 : 2));
    this.loadIdeas(true);
  }

  clearVaultFilters(): void {
    this.vaultSearch.set('');
    this.vaultMinScore.set(0);
    this.vaultVerifiedOnly.set(false);
    this.vaultHasPaymentProof.set(false);
    this.vaultMinSources.set(0);
    this.loadIdeas(true);
  }

  setVaultSort(sort: VaultSortChoice): void {
    this.vaultSort.set(sort);
    this.loadIdeas(true);
  }

  purgeLowScore(): void {
    if (!confirm('Delete all unstarred ideas with a score of 6 or lower?')) return;
    this.api.deleteLowScoreIdeas(6).subscribe({
      next: ({ deletedCount }) => {
        this.notify(
          deletedCount > 0
            ? `Cleaned up ${deletedCount} unstarred low-score ideas.`
            : 'No unstarred low-score ideas to clean up.',
          deletedCount > 0 ? 'success' : 'info'
        );
        this.refreshAfterBulkChange();
      },
      error: (err) => this.error(err, 'Failed to clean up low-score ideas.'),
    });
  }

  clearUnstarred(): void {
    if (!confirm('Delete every unstarred idea? Starred ideas are kept.')) return;
    this.api.deleteUnstarredIdeas().subscribe({
      next: ({ deletedCount }) => {
        this.notify(
          deletedCount > 0 ? `Cleared ${deletedCount} unstarred ideas.` : 'No unstarred ideas to clear.',
          deletedCount > 0 ? 'success' : 'info'
        );
        this.refreshAfterBulkChange();
      },
      error: (err) => this.error(err, 'Failed to clear unstarred ideas.'),
    });
  }

  private refreshAfterBulkChange(): void {
    this.loadIdeas(true);
    this.loadCounts();
    this.loadTopIdeas();
  }

  setLayoutMode(mode: LayoutMode): void {
    this.layoutMode.set(mode);
    this.expandedTableIdeaId.set(null);
    try {
      localStorage.setItem('painpoint-radar-layout', mode);
    } catch {
      // ignore
    }
  }

  toggleTableDetails(id: string): void {
    this.expandedTableIdeaId.update((curr) => (curr === id ? null : id));
  }

  isIdeaBusy(id: string): boolean {
    return this.busyIds().has(id);
  }

  isResearchingCompetitors(id: string): boolean {
    return this.researchingIds().has(id);
  }

  /** Replace an idea everywhere it is shown. */
  private patchIdea(updated: Idea): void {
    const swap = (list: Idea[]) => list.map((i) => (i._id === updated._id ? updated : i));
    this.ideas.update((list) => {
      const mapped = swap(list);
      return this.ideaScope() === 'starred' ? mapped.filter((i) => i.isBookmarked) : mapped;
    });
    this.topIdeas.update(swap);
    this.lastScanIdeas.update(swap);
  }

  private removeIdea(id: string): void {
    const drop = (list: Idea[]) => list.filter((i) => i._id !== id);
    this.ideas.update(drop);
    this.topIdeas.update(drop);
    this.lastScanIdeas.update(drop);
  }

  toggleBookmark(id: string): void {
    this.setBusy(id, true);
    this.api.toggleBookmark(id).subscribe({
      next: ({ idea: updated }) => {
        this.patchIdea(updated);
        this.starredTotalCount.update((c) => (updated.isBookmarked ? c + 1 : Math.max(0, c - 1)));
        if (this.ideaScope() === 'starred' && !updated.isBookmarked) {
          this.totalIdeasCount.update((c) => Math.max(0, c - 1));
        }
        this.setBusy(id, false);
        this.schedulePreferencesRefresh();
      },
      error: (err) => {
        this.setBusy(id, false);
        this.error(err, 'Failed to update bookmark state.');
      },
    });
  }

  researchCompetitors(id: string): void {
    if (this.isResearchingCompetitors(id)) return;
    this.researchingIds.update((prev) => new Set(prev).add(id));
    const done = () =>
      this.researchingIds.update((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });

    this.api.researchIdeaCompetitors(id, this.selectedProvider(), this.selectedSearchEngine()).subscribe({
      next: (res) => {
        this.patchIdea(res.idea);
        if (res.usageSummary) this.usageSummary.set(res.usageSummary);
        const count = res.idea.similarProducts?.length ?? 0;
        const dropped = res.unverifiedDropped?.length
          ? ` Dropped ${res.unverifiedDropped.length} unconfirmed name(s).`
          : '';
        this.notify(
          `Competitor research done: ${count} verified product${count === 1 ? '' : 's'} from ${res.liveSignalsCount} live signals.${dropped}`
        );
        this.expandedTableIdeaId.set(res.idea._id);
        done();
      },
      error: (err) => {
        done();
        this.error(err, 'Failed to research competitors for this idea.');
      },
    });
  }

  async findMoreEvidence(id: string): Promise<void> {
    if (this.evidenceProgress()[id]) return;
    const setStep = (message: string) => this.evidenceProgress.update((all) => ({ ...all, [id]: message }));
    setStep('Starting…');
    try {
      const res = await this.api.findMoreEvidence(id, this.selectedProvider(), setStep);
      this.patchIdea(res.idea);
      if (res.usageSummary) this.usageSummary.set(res.usageSummary);
      const outcome = `Evidence search done: ${res.added} of ${res.checked} posts show the same problem.`;
      this.notify([outcome, ...res.warnings.map((w) => `${w}.`)].join(' '), res.warnings.length ? 'info' : 'success');
    } catch (err) {
      this.notify(err instanceof Error ? err.message : 'Evidence search failed.', 'error');
    } finally {
      this.evidenceProgress.update(({ [id]: _done, ...rest }) => rest);
    }
  }

  /** Opens the optional "why?" dialog; the reason teaches the preference model. */
  requestDelete(id: string): void {
    this.pendingDeleteId.set(id);
  }

  cancelDelete(): void {
    this.pendingDeleteId.set(null);
  }

  confirmDelete(reason: DeleteReason | null): void {
    const id = this.pendingDeleteId();
    if (!id) return;
    const existing = this.pendingDeleteIdea();
    this.pendingDeleteId.set(null);
    this.setBusy(id, true);

    this.api.deleteIdea(id, reason).subscribe({
      next: ({ deletedId }) => {
        const wasListed = this.ideas().some((i) => i._id === deletedId);
        this.removeIdea(deletedId);
        if (wasListed) this.totalIdeasCount.update((c) => Math.max(0, c - 1));
        this.allIdeasCount.update((c) => Math.max(0, c - 1));
        if (existing?.isBookmarked) this.starredTotalCount.update((c) => Math.max(0, c - 1));
        this.setBusy(id, false);
        this.notify(reason ? 'Idea deleted. The radar will avoid ideas like it.' : 'Idea deleted.', 'info', 3500);
        this.schedulePreferencesRefresh();
      },
      error: (err) => {
        this.setBusy(id, false);
        this.error(err, 'Failed to delete idea.');
      },
    });
  }

  // =========================================================================
  // Learning
  // =========================================================================

  loadPreferences(): void {
    this.api.getPreferences().subscribe({
      next: (summary) => this.preferences.set(summary),
      error: () => {},
    });
  }

  /** The backend recomputes fit a few seconds after feedback; refresh after it. */
  private schedulePreferencesRefresh(delayMs = 6000): void {
    if (this.preferencesRefreshTimer) clearTimeout(this.preferencesRefreshTimer);
    this.preferencesRefreshTimer = setTimeout(() => {
      this.preferencesRefreshTimer = null;
      this.loadPreferences();
      if (this.vaultSort() === 'forYou') this.loadIdeas(true);
    }, delayMs);
  }

  recomputeLearning(): void {
    this.learningBusy.set(true);
    this.api.recomputePreferences().subscribe({
      next: (summary) => {
        this.preferences.set(summary);
        this.learningBusy.set(false);
        this.notify('Recomputed personal fit for the vault.');
        this.loadTopIdeas();
        if (this.vaultSort() === 'forYou') this.loadIdeas(true);
      },
      error: (err) => {
        this.learningBusy.set(false);
        this.error(err, 'Failed to recompute preferences.');
      },
    });
  }

  resetLearning(): void {
    if (
      !confirm(
        'Forget everything the app learned from your stars, deletes and searches? Deleted ideas will still not be regenerated.'
      )
    ) {
      return;
    }
    this.learningBusy.set(true);
    this.api.resetPreferences().subscribe({
      next: (summary) => {
        this.preferences.set(summary);
        this.learningBusy.set(false);
        this.notify('Learning reset. Personal fit scores cleared.', 'info');
        if (this.vaultSort() === 'forYou') this.vaultSort.set('newest');
        this.loadIdeas(true);
        this.loadTopIdeas();
      },
      error: (err) => {
        this.learningBusy.set(false);
        this.error(err, 'Failed to reset learning.');
      },
    });
  }

  reasonCount(reason: DeleteReason): number {
    return this.preferences()?.reasonCounts?.[reason] ?? 0;
  }

  ideaDetailsOpened(id: string): void {
    this.api.recordFeedback('details_open', id);
  }

  ideaSourceClicked(id: string, url: string): void {
    this.api.recordFeedback('source_click', id, url);
  }

  // =========================================================================
  // Usage & scan options
  // =========================================================================

  loadUsage(): void {
    this.api.getUsage().subscribe({
      next: (summary) => {
        this.usageSummary.set(summary);
        if (!this.providerManuallyPicked && summary.providers?.defaultProvider) {
          this.selectedProvider.set(summary.providers.defaultProvider);
        }
        if (!this.searchEngineManuallyPicked && summary.searchEngines?.defaultSearchEngine) {
          this.selectedSearchEngine.set(summary.searchEngines.defaultSearchEngine);
        }
      },
      error: () => {},
    });
  }

  selectSearchEngine(engine: SearchEngineChoice): void {
    this.searchEngineManuallyPicked = true;
    this.selectedSearchEngine.set(engine);
    if (this.autoRadar()?.enabled) {
      this.api.updateAutoRadarConfig({ searchEngine: engine, runImmediately: false }).subscribe({
        next: (status) => this.applyAutoRadarStatus(status),
      });
    }
  }

  selectDepth(depth: ResearchDepthChoice): void {
    this.selectedDepth.set(depth);
  }

  selectProvider(provider: AiProviderChoice): void {
    this.providerManuallyPicked = true;
    this.selectedProvider.set(provider);
    if (this.autoRadar()?.enabled) {
      this.api.updateAutoRadarConfig({ provider }).subscribe({
        next: (status) => this.applyAutoRadarStatus(status),
      });
    }
  }

  // =========================================================================
  // Manual scan
  // =========================================================================

  startScan(niche = this.nicheQuery()): void {
    const target = niche.trim();
    if (!target || this.isScanning()) return;
    this.nicheQuery.set(target);
    this.runScan(target);
  }

  stopScan(): void {
    if (!this.isScanning()) return;
    this.stopStreamFn?.();
    this.stopStreamFn = null;
    this.isScanning.set(false);
    this.scanProgress.set(null);
    this.notify('Scan stopped.', 'info');
    this.loadUsage();
  }

  isStageDone(stageName: 'searching' | 'analyzing' | 'saving'): boolean {
    const stage = this.scanProgress()?.stage;
    if (!stage) return false;
    const order = ['preparing', 'searching', 'analyzing', 'saving', 'done'];
    return order.indexOf(stage) > order.indexOf(stageName);
  }

  isStageActive(stageName: 'searching' | 'analyzing' | 'saving'): boolean {
    return this.scanProgress()?.stage === stageName;
  }

  private runScan(niche: string): void {
    this.isScanning.set(true);
    this.lastScanIdeas.set([]);
    this.lastScanSummary.set(null);
    this.lastScanNiche.set(niche);
    this.scanProgress.set({
      stage: 'preparing',
      percent: 5,
      message: `Starting scan for "${niche}"...`,
      tavilyCreditsUsed: 0,
      snippetsFound: 0,
    });

    this.stopStreamFn = this.api.streamResearch(
      niche,
      {
        onProgress: (event) => this.scanProgress.set(event),
        onTavilyResults: (incoming) => this.mergeTavilyResults(incoming),
        onComplete: (res) => {
          this.stopStreamFn = null;
          this.isScanning.set(false);
          this.scanProgress.set(null);
          this.lastScanIdeas.set(res.ideas);
          this.allIdeasCount.update((c) => c + res.ideas.length);
          if (this.ideaScope() === 'all' && this.ideasLoadedScope === 'all') {
            this.ideas.update((current) => [...res.ideas, ...current]);
            this.totalIdeasCount.update((c) => c + res.ideas.length);
          }
          if (res.scanUsage) this.lastScanUsage.set(res.scanUsage);
          if (res.usageSummary) this.usageSummary.set(res.usageSummary);
          else this.loadUsage();

          const via = res.fallbackUsed
            ? ' via Antigravity CLI (fallback)'
            : res.providerUsed === 'antigravity-cli'
              ? ' via Antigravity CLI'
              : '';
          const plat = res.platformsSearched?.length ? ` across ${res.platformsSearched.length} platforms` : '';
          const stats = res.filterStats;
          const filtered = stats
            ? [
                stats.rejectedNoEvidence ? `${stats.rejectedNoEvidence} without valid citations` : '',
                stats.rejectedNotSellable ? `${stats.rejectedNotSellable} nobody would pay for` : '',
                stats.rejectedTooNarrow ? `${stats.rejectedTooNarrow} for too small an audience` : '',
                stats.rejectedNoDemand ? `${stats.rejectedNoDemand} with no sign anyone pays` : '',
                stats.rejectedNoChannel
                  ? `${stats.rejectedNoChannel} cheap consumer app with no free way to reach buyers`
                  : '',
                stats.rejectedLowQuality ? `${stats.rejectedLowQuality} low-score` : '',
                stats.duplicates ? `${stats.duplicates} duplicate` : '',
                stats.similarToRejected ? `${stats.similarToRejected} similar to ideas you deleted` : '',
                stats.rejectedUnsupported ? `${stats.rejectedUnsupported} not supported by evidence` : '',
              ].filter(Boolean)
            : [];
          const filteredNote = filtered.length ? ` Filtered out: ${filtered.join(', ')}.` : '';
          const warn = res.warnings?.length ? ` ⚠ ${res.warnings.join(' · ')}` : '';
          const summary = `Found ${res.ideas.length} evidence-backed ideas from ${res.snippetsAnalyzed} live signals${plat}${via}.${filteredNote}${warn}`;
          this.lastScanSummary.set(summary);
          this.notify(
            `Scan for "${res.niche}" finished: ${res.ideas.length} new idea${res.ideas.length === 1 ? '' : 's'}.`
          );
          this.loadPreferences();
        },
        onError: (message) => {
          this.stopStreamFn = null;
          this.isScanning.set(false);
          this.scanProgress.set(null);
          this.notify(message, 'error');
          this.loadUsage();
        },
        onAbort: () => {
          this.stopStreamFn = null;
          this.isScanning.set(false);
          this.scanProgress.set(null);
          this.loadUsage();
        },
      },
      this.selectedProvider(),
      this.selectedSearchEngine(),
      this.selectedDepth()
    );
  }

  // =========================================================================
  // Search threads
  // =========================================================================

  loadTavilyResults(): void {
    this.api.getTavilyResults(undefined, this.threadSearch()).subscribe({
      next: ({ results }) => this.tavilyResults.set(results),
      error: () => {},
    });
  }

  onThreadSearchChange(query: string): void {
    this.threadSearch.set(query);
    this.debounce(() => this.loadTavilyResults());
  }

  deleteTavilyResult(id: string): void {
    this.setBusy(id, true);
    this.api.deleteTavilyResult(id).subscribe({
      next: ({ deletedId }) => {
        this.tavilyResults.update((list) => list.filter((r) => r._id !== deletedId));
        this.setBusy(id, false);
      },
      error: (err) => {
        this.setBusy(id, false);
        this.error(err, 'Failed to delete search result.');
      },
    });
  }

  private mergeTavilyResults(incoming: TavilyResult[]): void {
    if (!Array.isArray(incoming) || incoming.length === 0) return;
    this.tavilyResults.update((existing) => {
      const ids = new Set(incoming.map((r) => r._id));
      return [...incoming, ...existing.filter((r) => !ids.has(r._id))];
    });
  }

  // =========================================================================
  // One-liners
  // =========================================================================

  loadOneLiners(): void {
    this.api.getOneLiners({ q: this.oneLinerSearch() }).subscribe({
      next: ({ oneLiners }) => this.oneLiners.set(oneLiners),
      error: () => {},
    });
  }

  onOneLinerSearchChange(query: string): void {
    this.oneLinerSearch.set(query);
    this.debounce(() => this.loadOneLiners());
  }

  generateOneLiners(): void {
    if (this.isGeneratingOneLiners()) return;
    this.isGeneratingOneLiners.set(true);
    this.api
      .generateOneLiners({
        focus: this.oneLinerFocus(),
        starredOnly: this.oneLinerStarredOnly(),
        provider: this.selectedProvider(),
      })
      .subscribe({
        next: (res) => {
          this.isGeneratingOneLiners.set(false);
          this.oneLiners.update((current) => [...res.oneLiners, ...current]);
          if (res.usageSummary) this.usageSummary.set(res.usageSummary);
          else this.loadUsage();
          this.notify(`Distilled ${res.generatedCount} one-liners from ${res.sourceIdeasAnalyzed} vault ideas.`);
        },
        error: (err) => {
          this.isGeneratingOneLiners.set(false);
          this.error(err, 'Failed to generate one-liners.');
        },
      });
  }

  toggleOneLinerBookmark(id: string): void {
    this.setBusy(id, true);
    this.api.toggleOneLinerBookmark(id).subscribe({
      next: ({ oneLiner: updated }) => {
        this.oneLiners.update((list) => list.map((i) => (i._id === updated._id ? updated : i)));
        this.setBusy(id, false);
      },
      error: (err) => {
        this.setBusy(id, false);
        this.error(err, 'Failed to update bookmark.');
      },
    });
  }

  deleteOneLiner(id: string): void {
    this.setBusy(id, true);
    this.api.deleteOneLiner(id).subscribe({
      next: ({ deletedId }) => {
        this.oneLiners.update((list) => list.filter((i) => i._id !== deletedId));
        this.setBusy(id, false);
      },
      error: (err) => {
        this.setBusy(id, false);
        this.error(err, 'Failed to delete one-liner.');
      },
    });
  }

  // =========================================================================
  // Auto-Radar
  // =========================================================================

  loadAutoRadar(): void {
    this.api.getAutoRadarStatus().subscribe({
      next: (status) => {
        this.lastKnownAutoRuns = status.runsCompleted;
        this.wasAutoRunning = status.isRunningNow;
        this.applyAutoRadarStatus(status);
      },
      error: () => {},
    });
  }

  loadAutoRadarHistory(): void {
    this.historyWanted = true;
    this.isLoadingHistory.set(true);
    this.api.getAutoRadarHistory(20).subscribe({
      next: ({ history }) => {
        this.autoRadarHistory.set(history);
        this.isLoadingHistory.set(false);
      },
      error: () => this.isLoadingHistory.set(false),
    });
  }

  toggleAutoRadar(): void {
    if (this.isTogglingAuto()) return;
    const nextEnabled = !(this.autoRadar()?.enabled ?? false);
    this.isTogglingAuto.set(true);
    this.api
      .updateAutoRadarConfig({
        enabled: nextEnabled,
        provider: this.selectedProvider(),
        searchEngine: this.selectedSearchEngine(),
        runImmediately: nextEnabled,
      })
      .subscribe({
        next: (status) => {
          this.isTogglingAuto.set(false);
          this.applyAutoRadarStatus(status);
          this.notify(
            status.enabled
              ? status.discoveryMode === 'ai-dynamic'
                ? 'Auto-Radar on: AI discovers live niches continuously.'
                : `Auto-Radar on: scanning the watchlist continuously, starting with "${status.nextNiche}".`
              : 'Auto-Radar paused.',
            status.enabled ? 'success' : 'info'
          );
        },
        error: (err) => {
          this.isTogglingAuto.set(false);
          this.error(err, 'Failed to update Auto-Radar.');
        },
      });
  }

  selectDiscoveryMode(mode: DiscoveryModeChoice): void {
    this.api.updateAutoRadarConfig({ discoveryMode: mode, runImmediately: false }).subscribe({
      next: (status) => this.applyAutoRadarStatus(status),
      error: (err) => this.error(err, 'Failed to switch discovery mode.'),
    });
  }

  selectAutoRadarUseAi(useAi: boolean): void {
    this.api.updateAutoRadarConfig({ useAi, runImmediately: false }).subscribe({
      next: (status) => {
        this.applyAutoRadarStatus(status);
        this.notify(
          useAi
            ? 'Auto-Radar will use AI from the next cycle.'
            : 'Auto-Radar switched to No-AI (rule-based, 0 tokens).',
          'info',
          3500
        );
      },
      error: (err) => this.error(err, 'Failed to switch AI usage mode.'),
    });
  }

  addWatchlistNiche(): void {
    const niche = this.newWatchlistNiche().trim();
    const current = this.autoRadar()?.niches ?? [];
    if (niche.length < 2) return;
    if (current.some((n) => n.toLowerCase() === niche.toLowerCase())) {
      this.newWatchlistNiche.set('');
      return;
    }
    this.api.updateAutoRadarConfig({ niches: [...current, niche], runImmediately: false }).subscribe({
      next: (status) => {
        this.newWatchlistNiche.set('');
        this.applyAutoRadarStatus(status);
      },
      error: (err) => this.error(err, 'Failed to add niche to the watchlist.'),
    });
  }

  removeWatchlistNiche(niche: string): void {
    const current = this.autoRadar()?.niches ?? [];
    if (current.length <= 1) return;
    this.api.updateAutoRadarConfig({ niches: current.filter((n) => n !== niche), runImmediately: false }).subscribe({
      next: (status) => this.applyAutoRadarStatus(status),
      error: (err) => this.error(err, 'Failed to remove niche from the watchlist.'),
    });
  }

  runAutoRadarNow(): void {
    this.api.runAutoRadarNow().subscribe({
      next: (status) => this.applyAutoRadarStatus(status),
      error: (err) => this.error(err, 'Failed to start Auto-Radar scan.'),
    });
  }

  private applyAutoRadarStatus(status: AutoRadarStatus): void {
    this.autoRadar.set(status);
    const finishedRun = status.runsCompleted > this.lastKnownAutoRuns || (this.wasAutoRunning && !status.isRunningNow);
    this.lastKnownAutoRuns = status.runsCompleted;
    this.wasAutoRunning = status.isRunningNow;

    if (finishedRun) {
      if (this.ideasLoadedScope) this.loadIdeas(true);
      this.loadCounts();
      this.loadTopIdeas();
      this.loadTavilyResults();
      this.loadUsage();
      if (this.historyWanted) this.loadAutoRadarHistory();
    }

    if (status.enabled || status.isRunningNow) this.startAutoPolling();
    else this.stopAutoPolling();
  }

  private startAutoPolling(): void {
    if (this.autoPollTimer) return;
    this.autoPollTimer = setInterval(() => {
      this.api.getAutoRadarStatus().subscribe({
        next: (status) => this.applyAutoRadarStatus(status),
      });
    }, 6000);
  }

  private stopAutoPolling(): void {
    if (this.autoPollTimer) {
      clearInterval(this.autoPollTimer);
      this.autoPollTimer = null;
    }
  }

  // =========================================================================
  // Helpers
  // =========================================================================

  formatSourceLabel(url: string): string {
    try {
      const parsed = new URL(url);
      const host = parsed.hostname.replace(/^www\./, '');
      if (host === 'reddit.com' || host.endsWith('.reddit.com')) {
        const match = parsed.pathname.match(/^\/r\/([^/]+)/);
        return match ? `r/${match[1]}` : 'reddit.com';
      }
      return host;
    } catch {
      return 'Source';
    }
  }

  getScoreClass(idea: Idea): string {
    const total = idea.validationScorecard?.totalScore;
    if (total) {
      if (total >= 38) return 'score-high';
      if (total >= 28) return 'score-mid';
      return 'score-low';
    }
    if (idea.willingnessToPayScore >= 8) return 'score-high';
    if (idea.willingnessToPayScore >= 5) return 'score-mid';
    return 'score-low';
  }

  private debounce(fn: () => void, ms = 280): void {
    if (this.searchDebounce) clearTimeout(this.searchDebounce);
    this.searchDebounce = setTimeout(fn, ms);
  }

  private setBusy(id: string, busy: boolean): void {
    this.busyIds.update((prev) => {
      const next = new Set(prev);
      if (busy) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  private watchCompact(): boolean {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    const mq = window.matchMedia('(max-width: 640px)');
    mq.addEventListener?.('change', (e) => this.isCompact.set(e.matches));
    return mq.matches;
  }

  private readLayout(): LayoutMode {
    try {
      const saved = localStorage.getItem('painpoint-radar-layout');
      if (saved === 'grid' || saved === 'list' || saved === 'table') return saved;
    } catch {
      // ignore
    }
    return 'grid';
  }
}
