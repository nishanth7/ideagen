import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IdeaCardComponent } from './components/idea-card/idea-card.component';
import { IdeaSkeletonComponent } from './components/idea-skeleton/idea-skeleton.component';
import { ServerStatusComponent } from './components/server-status/server-status.component';
import { TavilyCardComponent } from './components/tavily-card/tavily-card.component';
import {
  AiProviderChoice,
  AutoRadarRunLog,
  AutoRadarStatus,
  DELETE_REASON_OPTIONS,
  DeleteReason,
  DiscoveryModeChoice,
  Idea,
  OneLinerIdea,
  ResearchDepthChoice,
  ScanProgressEvent,
  ScanUsage,
  SearchEngineChoice,
  TavilyResult,
  PreferenceSummary,
  UsageSummary,
  VaultSortChoice,
} from './models/idea.model';
import { IdeaService } from './services/idea.service';
import { ThemeService } from './services/theme.service';

export type VaultTab = 'all' | 'starred' | 'one-liners' | 'tavily';
export type LayoutMode = 'grid' | 'list' | 'table';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    IdeaCardComponent,
    IdeaSkeletonComponent,
    ServerStatusComponent,
    TavilyCardComponent,
  ],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent implements OnInit, OnDestroy {
  private readonly ideaService = inject(IdeaService);
  readonly themeService = inject(ThemeService);

  readonly quickNiches = [
    'Embedded / IoT',
    'Indian SMBs',
    'Ed-Tech',
    'Freelance Designers',
    'Shopify Merchants',
  ];

  // Auth gate state
  readonly authChecking = signal(true);
  readonly authRequired = signal(false);
  readonly authenticated = signal(false);
  readonly passcodeInput = signal('');
  readonly authError = signal<string | null>(null);
  readonly isUnlocking = signal(false);

  // Research & Vault state
  readonly nicheQuery = signal('');
  readonly activeTab = signal<VaultTab>('all');
  readonly ideas = signal<Idea[]>([]);
  readonly totalIdeasCount = signal(0);
  readonly starredTotalCount = signal(0);
  readonly ideasPage = signal(1);
  readonly hasMoreIdeas = signal(false);
  readonly isLoadingMore = signal(false);

  readonly vaultSearch = signal('');
  readonly vaultMinScore = signal(0);
  readonly vaultSort = signal<VaultSortChoice>('newest');

  // Self-learning: delete-reason dialog + learned-preferences panel
  readonly deleteReasonOptions = DELETE_REASON_OPTIONS;
  readonly pendingDeleteId = signal<string | null>(null);
  readonly pendingDeleteIdea = computed(() => {
    const id = this.pendingDeleteId();
    return id ? this.ideas().find((i) => i._id === id) ?? null : null;
  });
  readonly preferences = signal<PreferenceSummary | null>(null);
  readonly showLearningPanel = signal(false);
  readonly learningBusy = signal(false);
  private preferencesRefreshTimer: ReturnType<typeof setTimeout> | null = null;

  readonly tavilyResults = signal<TavilyResult[]>([]);
  readonly isLoadingList = signal(false);
  readonly isScanning = signal(false);
  readonly busyIds = signal<Set<string>>(new Set());
  readonly researchingIds = signal<Set<string>>(new Set());
  readonly errorMessage = signal<string | null>(null);
  readonly statusMessage = signal<string | null>(null);

  readonly scanProgress = signal<ScanProgressEvent | null>(null);
  readonly lastScanUsage = signal<ScanUsage | null>(null);
  readonly usageSummary = signal<UsageSummary | null>(null);
  readonly selectedProvider = signal<AiProviderChoice>('auto');
  readonly selectedSearchEngine = signal<SearchEngineChoice>('free');
  readonly selectedDepth = signal<ResearchDepthChoice>('deep');
  readonly autoRadar = signal<AutoRadarStatus | null>(null);
  readonly isTogglingAuto = signal(false);
  readonly newWatchlistNiche = signal('');

  readonly showAutoHistory = signal(false);
  readonly autoRadarHistory = signal<AutoRadarRunLog[]>([]);
  readonly isLoadingHistory = signal(false);

  readonly layoutMode = signal<LayoutMode>(this.resolveInitialLayout());
  readonly showMobileOptions = signal(false);
  readonly expandedTableIdeaId = signal<string | null>(null);
  readonly showServerPanel = signal(this.readServerPanelPreference());

  // Single-Line Ideas state
  readonly oneLiners = signal<OneLinerIdea[]>([]);
  readonly oneLinerFocus = signal('');
  readonly oneLinerStarredOnly = signal(false);
  readonly isGeneratingOneLiners = signal(false);

  private providerManuallyPicked = false;
  private searchEngineManuallyPicked = false;
  private vaultSearchDebounce: ReturnType<typeof setTimeout> | null = null;

  readonly searchEngineOptions: Array<{ id: SearchEngineChoice; label: string }> = [
    { id: 'free', label: 'Free Web (8 Platforms · 0 cr)' },
    { id: 'tavily', label: 'Tavily Web + G2' },
    { id: 'hybrid', label: 'Hybrid Deep (All + Tavily)' },
  ];

  readonly researchDepthOptions: Array<{ id: ResearchDepthChoice; label: string }> = [
    { id: 'deep', label: 'Deep (Multi-Platform + Replies)' },
    { id: 'standard', label: 'Fast' },
  ];

  readonly providerOptions: Array<{ id: AiProviderChoice; label: string }> = [
    { id: 'auto', label: 'Auto (Fallback)' },
    { id: 'gemini', label: 'Gemini API' },
    { id: 'antigravity-cli', label: 'Antigravity CLI (agy)' },
  ];

  readonly intervalOptions: Array<{ minutes: number; label: string }> = [
    { minutes: 15, label: '15m' },
    { minutes: 60, label: '1h' },
    { minutes: 360, label: '6h' },
    { minutes: 1440, label: '24h' },
  ];

  readonly scoreFilterOptions = [
    { value: 0, label: 'All Scores' },
    { value: 7, label: '7+ Score' },
    { value: 8, label: '8+ Score' },
    { value: 9, label: '9+ Score' },
  ];

  private stopStreamFn: (() => void) | null = null;
  private autoPollTimer: ReturnType<typeof setInterval> | null = null;
  private lastKnownAutoRuns = 0;
  private wasAutoRunning = false;

  readonly starredCount = computed(() =>
    Math.max(
      this.starredTotalCount(),
      this.ideas().filter((idea) => idea.isBookmarked).length
    )
  );

  readonly displayedIdeas = computed(() => this.ideas());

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

  readonly skeletonSlots = [1, 2, 3];

  ngOnInit(): void {
    this.checkAuthAndBootstrap();
  }

  ngOnDestroy(): void {
    this.stopStreamFn?.();
    this.stopAutoPolling();
    if (this.vaultSearchDebounce) {
      clearTimeout(this.vaultSearchDebounce);
    }
    if (this.preferencesRefreshTimer) {
      clearTimeout(this.preferencesRefreshTimer);
    }
  }

  checkAuthAndBootstrap(): void {
    this.authChecking.set(true);
    this.ideaService.getAuthStatus().subscribe({
      next: (status) => {
        this.authChecking.set(false);
        this.authRequired.set(status.authRequired);
        this.authenticated.set(status.authenticated);
        if (status.authenticated) {
          this.loadWorkspaceData();
        }
      },
      error: () => {
        this.authChecking.set(false);
        this.authenticated.set(true);
        this.loadWorkspaceData();
      },
    });
  }

  onUnlockSubmit(): void {
    const passcode = this.passcodeInput();
    if (!passcode || this.isUnlocking()) return;

    this.isUnlocking.set(true);
    this.authError.set(null);

    this.ideaService.loginWithPasscode(passcode).subscribe({
      next: (res) => {
        this.isUnlocking.set(false);
        if (res.token) {
          this.ideaService.saveAuthToken(res.token);
        }
        this.passcodeInput.set('');
        this.authenticated.set(true);
        this.loadWorkspaceData();
      },
      error: (err) => {
        this.isUnlocking.set(false);
        this.authError.set(err?.error?.error || 'Invalid passcode.');
      },
    });
  }

  onLockApp(): void {
    this.ideaService.saveAuthToken(null);
    this.stopAutoPolling();
    this.authenticated.set(false);
    this.ideas.set([]);
    this.tavilyResults.set([]);
  }

  private loadWorkspaceData(): void {
    this.loadIdeas(true);
    this.loadOneLiners();
    this.loadTavilyResults();
    this.loadUsage();
    this.loadAutoRadar();
    this.loadPreferences();
  }

  loadPreferences(): void {
    this.ideaService.getPreferences().subscribe({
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

  toggleLearningPanel(): void {
    this.showLearningPanel.update((v) => !v);
    if (this.showLearningPanel()) this.loadPreferences();
  }

  onRecomputeLearning(): void {
    this.learningBusy.set(true);
    this.ideaService.recomputePreferences().subscribe({
      next: (summary) => {
        this.preferences.set(summary);
        this.learningBusy.set(false);
        this.statusMessage.set('Recomputed personal fit for the vault.');
        if (this.vaultSort() === 'forYou') this.loadIdeas(true);
      },
      error: (err) => {
        this.learningBusy.set(false);
        this.errorMessage.set(err?.error?.error || 'Failed to recompute preferences.');
      },
    });
  }

  onResetLearning(): void {
    if (!confirm('Forget everything the app learned from your stars, deletes and searches? Deleted ideas will still not be regenerated.')) {
      return;
    }
    this.learningBusy.set(true);
    this.ideaService.resetPreferences().subscribe({
      next: (summary) => {
        this.preferences.set(summary);
        this.learningBusy.set(false);
        this.statusMessage.set('Learning reset. Personal fit scores cleared.');
        if (this.vaultSort() === 'forYou') this.onSelectVaultSort('newest');
        else this.loadIdeas(true);
      },
      error: (err) => {
        this.learningBusy.set(false);
        this.errorMessage.set(err?.error?.error || 'Failed to reset learning.');
      },
    });
  }

  reasonCount(reason: DeleteReason): number {
    return this.preferences()?.reasonCounts?.[reason] ?? 0;
  }

  onIdeaDetailsOpened(id: string): void {
    this.ideaService.recordFeedback('details_open', id);
  }

  onIdeaSourceClick(id: string, url: string): void {
    this.ideaService.recordFeedback('source_click', id, url);
  }

  loadIdeas(resetPage = true): void {
    if (resetPage) {
      this.isLoadingList.set(true);
      this.ideasPage.set(1);
    } else {
      this.isLoadingMore.set(true);
    }
    this.errorMessage.set(null);

    const pageToFetch = resetPage ? 1 : this.ideasPage() + 1;

    this.ideaService
      .getIdeas({
        bookmarked: this.activeTab() === 'starred',
        q: this.vaultSearch(),
        minScore: this.vaultMinScore(),
        sort: this.vaultSort(),
        page: pageToFetch,
        limit: 24,
      })
      .subscribe({
        next: (res) => {
          this.isLoadingList.set(false);
          this.isLoadingMore.set(false);
          this.ideasPage.set(res.page ?? pageToFetch);
          this.hasMoreIdeas.set(Boolean(res.hasMore));
          if (typeof res.total === 'number') {
            this.totalIdeasCount.set(res.total);
          } else {
            this.totalIdeasCount.set(res.ideas.length);
          }
          if (typeof res.starredTotal === 'number') {
            this.starredTotalCount.set(res.starredTotal);
          }

          if (resetPage) {
            this.ideas.set(res.ideas);
          } else {
            this.ideas.update((current) => [...current, ...res.ideas]);
          }
        },
        error: (err) => {
          this.isLoadingList.set(false);
          this.isLoadingMore.set(false);
          if (err?.status === 401) {
            this.onLockApp();
            return;
          }
          this.errorMessage.set(
            err?.error?.error ||
              'Could not reach the PainPoint Radar backend API (/api). Make sure the backend server is running.'
          );
        },
      });
  }

  onLoadMoreIdeas(): void {
    if (!this.hasMoreIdeas() || this.isLoadingMore()) return;
    this.loadIdeas(false);
  }

  onVaultSearchChange(query: string): void {
    this.vaultSearch.set(query);
    if (this.vaultSearchDebounce) {
      clearTimeout(this.vaultSearchDebounce);
    }
    this.vaultSearchDebounce = setTimeout(() => {
      if (this.activeTab() === 'tavily') {
        this.loadTavilyResults();
      } else if (this.activeTab() === 'one-liners') {
        this.loadOneLiners();
      } else {
        this.loadIdeas(true);
      }
    }, 280);
  }

  onSelectMinScore(score: number): void {
    this.vaultMinScore.set(score);
    this.loadIdeas(true);
  }

  onSelectVaultSort(sort: VaultSortChoice): void {
    this.vaultSort.set(sort);
    this.loadIdeas(true);
  }

  onPurgeLowScore(): void {
    this.errorMessage.set(null);
    this.ideaService.deleteLowScoreIdeas(6).subscribe({
      next: ({ deletedCount }) => {
        this.statusMessage.set(
          deletedCount > 0
            ? `Cleaned up ${deletedCount} unstarred low-score ideas (score ≤ 6).`
            : 'No unstarred low-score ideas (score ≤ 6) to clean up.'
        );
        this.loadIdeas(true);
      },
      error: (err) => {
        this.errorMessage.set(
          err?.error?.error || 'Failed to clean up low-score ideas.'
        );
      },
    });
  }

  onClearUnstarredIdeas(): void {
    this.errorMessage.set(null);
    this.ideaService.deleteUnstarredIdeas().subscribe({
      next: ({ deletedCount }) => {
        this.statusMessage.set(
          deletedCount > 0
            ? `Cleared ${deletedCount} unstarred ideas from the vault (starred ideas preserved).`
            : 'No unstarred ideas to clear.'
        );
        this.loadIdeas(true);
      },
      error: (err) => {
        this.errorMessage.set(
          err?.error?.error || 'Failed to clear unstarred ideas.'
        );
      },
    });
  }

  loadUsage(): void {
    this.ideaService.getUsage().subscribe({
      next: (summary) => {
        this.usageSummary.set(summary);
        if (!this.providerManuallyPicked && summary.providers?.defaultProvider) {
          this.selectedProvider.set(summary.providers.defaultProvider);
        }
        if (
          !this.searchEngineManuallyPicked &&
          summary.searchEngines?.defaultSearchEngine
        ) {
          this.selectedSearchEngine.set(summary.searchEngines.defaultSearchEngine);
        }
      },
      error: () => {
        // Keep usage HUD silent if backend is unreachable
      },
    });
  }

  onSelectSearchEngine(engine: SearchEngineChoice): void {
    this.searchEngineManuallyPicked = true;
    this.selectedSearchEngine.set(engine);
    if (this.autoRadar()?.enabled) {
      this.ideaService
        .updateAutoRadarConfig({ searchEngine: engine, runImmediately: false })
        .subscribe({
          next: (status) => this.applyAutoRadarStatus(status),
        });
    }
  }

  onSelectDepth(depth: ResearchDepthChoice): void {
    this.selectedDepth.set(depth);
  }

  loadTavilyResults(): void {
    this.ideaService.getTavilyResults(undefined, this.vaultSearch()).subscribe({
      next: ({ results }) => {
        this.tavilyResults.set(results);
      },
      error: () => {
        // Keep silent if backend is unreachable
      },
    });
  }

  onDeleteTavilyResult(id: string): void {
    this.setBusy(id, true);
    this.errorMessage.set(null);

    this.ideaService.deleteTavilyResult(id).subscribe({
      next: ({ deletedId }) => {
        this.tavilyResults.update((current) =>
          current.filter((item) => item._id !== deletedId)
        );
        this.setBusy(id, false);
      },
      error: (err) => {
        this.setBusy(id, false);
        this.errorMessage.set(
          err?.error?.error || 'Failed to delete search result.'
        );
      },
    });
  }

  onSelectProvider(provider: AiProviderChoice): void {
    this.providerManuallyPicked = true;
    this.selectedProvider.set(provider);
    if (this.autoRadar()?.enabled) {
      this.ideaService.updateAutoRadarConfig({ provider }).subscribe({
        next: (status) => this.applyAutoRadarStatus(status),
      });
    }
  }

  loadAutoRadar(): void {
    this.ideaService.getAutoRadarStatus().subscribe({
      next: (status) => {
        this.lastKnownAutoRuns = status.runsCompleted;
        this.wasAutoRunning = status.isRunningNow;
        this.applyAutoRadarStatus(status);
      },
      error: () => {
        // Keep silent if backend is unreachable
      },
    });
  }

  onToggleAutoHistory(): void {
    const next = !this.showAutoHistory();
    this.showAutoHistory.set(next);
    if (next) {
      this.loadAutoRadarHistory();
    }
  }

  loadAutoRadarHistory(): void {
    this.isLoadingHistory.set(true);
    this.ideaService.getAutoRadarHistory(15).subscribe({
      next: ({ history }) => {
        this.autoRadarHistory.set(history);
        this.isLoadingHistory.set(false);
      },
      error: () => {
        this.isLoadingHistory.set(false);
      },
    });
  }

  onToggleAutoRadar(): void {
    if (this.isTogglingAuto()) return;
    const nextEnabled = !(this.autoRadar()?.enabled ?? false);
    this.isTogglingAuto.set(true);
    this.errorMessage.set(null);

    this.ideaService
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
          this.statusMessage.set(
            status.enabled
              ? status.discoveryMode === 'ai-dynamic'
                ? `Auto-Radar enabled — AI is dynamically discovering live niches every ${status.intervalMinutes} min.`
                : `Auto-Radar enabled — scanning "${status.nextNiche}" every ${status.intervalMinutes} min.`
              : 'Auto-Radar paused.'
          );
        },
        error: (err) => {
          this.isTogglingAuto.set(false);
          this.errorMessage.set(
            err?.error?.error || 'Failed to update Auto-Radar setting.'
          );
        },
      });
  }

  onSelectDiscoveryMode(mode: DiscoveryModeChoice): void {
    this.ideaService
      .updateAutoRadarConfig({ discoveryMode: mode, runImmediately: false })
      .subscribe({
        next: (status) => this.applyAutoRadarStatus(status),
        error: (err) => {
          this.errorMessage.set(
            err?.error?.error || 'Failed to switch Auto-Radar discovery mode.'
          );
        },
      });
  }

  onSelectInterval(minutes: number): void {
    this.ideaService
      .updateAutoRadarConfig({ intervalMinutes: minutes, runImmediately: false })
      .subscribe({
        next: (status) => this.applyAutoRadarStatus(status),
        error: (err) => {
          this.errorMessage.set(
            err?.error?.error || 'Failed to update scan interval.'
          );
        },
      });
  }

  onAddWatchlistNiche(): void {
    const niche = this.newWatchlistNiche().trim();
    const current = this.autoRadar()?.niches ?? [];
    if (niche.length < 2) return;

    const exists = current.some((n) => n.toLowerCase() === niche.toLowerCase());
    if (exists) {
      this.newWatchlistNiche.set('');
      return;
    }

    this.ideaService
      .updateAutoRadarConfig({ niches: [...current, niche], runImmediately: false })
      .subscribe({
        next: (status) => {
          this.newWatchlistNiche.set('');
          this.applyAutoRadarStatus(status);
        },
        error: (err) => {
          this.errorMessage.set(
            err?.error?.error || 'Failed to add niche to Auto-Radar watchlist.'
          );
        },
      });
  }

  onRemoveWatchlistNiche(niche: string): void {
    const current = this.autoRadar()?.niches ?? [];
    if (current.length <= 1) return;

    const updated = current.filter((n) => n !== niche);
    this.ideaService
      .updateAutoRadarConfig({ niches: updated, runImmediately: false })
      .subscribe({
        next: (status) => this.applyAutoRadarStatus(status),
        error: (err) => {
          this.errorMessage.set(
            err?.error?.error || 'Failed to remove niche from Auto-Radar watchlist.'
          );
        },
      });
  }

  onRunAutoRadarNow(): void {
    this.ideaService.runAutoRadarNow().subscribe({
      next: (status) => this.applyAutoRadarStatus(status),
      error: (err) => {
        this.errorMessage.set(
          err?.error?.error || 'Failed to start Auto-Radar scan.'
        );
      },
    });
  }

  onScanSubmit(): void {
    if (this.isScanning()) {
      this.onStopScan();
      return;
    }

    const niche = this.nicheQuery().trim();
    if (!niche) {
      return;
    }
    this.runScan(niche);
  }

  onSelectQuickNiche(niche: string): void {
    this.nicheQuery.set(niche);
    if (!this.isScanning()) {
      this.runScan(niche);
    }
  }

  onStopScan(): void {
    if (!this.isScanning()) return;
    this.stopStreamFn?.();
    this.stopStreamFn = null;
    this.isScanning.set(false);
    this.scanProgress.set(null);
    this.statusMessage.set('Scan stopped by user.');
    this.loadUsage();
  }

  setTab(tab: VaultTab): void {
    if (this.activeTab() === tab) return;
    this.activeTab.set(tab);
    this.expandedTableIdeaId.set(null);
    if (tab === 'tavily') {
      this.loadTavilyResults();
    } else if (tab === 'one-liners') {
      this.loadOneLiners();
    } else {
      this.loadIdeas(true);
    }
  }

  loadOneLiners(): void {
    this.ideaService.getOneLiners({ q: this.vaultSearch() }).subscribe({
      next: ({ oneLiners }) => {
        this.oneLiners.set(oneLiners);
      },
      error: () => {
        // Keep silent if backend is unreachable
      },
    });
  }

  onGenerateOneLiners(): void {
    if (this.isGeneratingOneLiners()) return;
    this.isGeneratingOneLiners.set(true);
    this.errorMessage.set(null);
    this.statusMessage.set(null);

    this.ideaService
      .generateOneLiners({
        focus: this.oneLinerFocus(),
        starredOnly: this.oneLinerStarredOnly(),
        provider: this.selectedProvider(),
      })
      .subscribe({
        next: (res) => {
          this.isGeneratingOneLiners.set(false);
          this.oneLiners.update((current) => [...res.oneLiners, ...current]);
          if (res.usageSummary) {
            this.usageSummary.set(res.usageSummary);
          } else {
            this.loadUsage();
          }
          this.statusMessage.set(
            `Distilled ${res.generatedCount} single-line Micro-SaaS ideas from ${res.sourceIdeasAnalyzed} vault ideas.`
          );
        },
        error: (err) => {
          this.isGeneratingOneLiners.set(false);
          this.errorMessage.set(
            err?.error?.error || 'Failed to synthesize single-line ideas.'
          );
        },
      });
  }

  onToggleOneLinerBookmark(id: string): void {
    this.setBusy(id, true);
    this.ideaService.toggleOneLinerBookmark(id).subscribe({
      next: ({ oneLiner: updated }) => {
        this.oneLiners.update((list) =>
          list.map((item) => (item._id === updated._id ? updated : item))
        );
        this.setBusy(id, false);
      },
      error: (err) => {
        this.setBusy(id, false);
        this.errorMessage.set(
          err?.error?.error || 'Failed to update bookmark.'
        );
      },
    });
  }

  onDeleteOneLiner(id: string): void {
    this.setBusy(id, true);
    this.ideaService.deleteOneLiner(id).subscribe({
      next: ({ deletedId }) => {
        this.oneLiners.update((list) =>
          list.filter((item) => item._id !== deletedId)
        );
        this.setBusy(id, false);
      },
      error: (err) => {
        this.setBusy(id, false);
        this.errorMessage.set(
          err?.error?.error || 'Failed to delete single-line idea.'
        );
      },
    });
  }

  onResearchOneLiner(item: OneLinerIdea): void {
    const query = (item.niche || item.targetBuyer || item.oneLiner).trim();
    if (!query || this.isScanning()) return;
    this.nicheQuery.set(query);
    this.runScan(query);
  }

  setLayoutMode(mode: LayoutMode): void {
    this.layoutMode.set(mode);
    this.expandedTableIdeaId.set(null);
    try {
      localStorage.setItem('painpoint-radar-layout', mode);
    } catch {
      // Ignore storage errors
    }
  }

  toggleMobileOptions(): void {
    this.showMobileOptions.update((v) => !v);
  }

  toggleServerPanel(): void {
    const next = !this.showServerPanel();
    this.showServerPanel.set(next);
    try {
      localStorage.setItem('painpoint-radar-server-panel', String(next));
    } catch {
      // Ignore storage failures
    }
  }

  private readServerPanelPreference(): boolean {
    try {
      const saved = localStorage.getItem('painpoint-radar-server-panel');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  }

  toggleTableDetails(id: string): void {
    this.expandedTableIdeaId.update((curr) => (curr === id ? null : id));
  }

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
    if (idea.validationScorecard?.totalScore) {
      const total = idea.validationScorecard.totalScore;
      if (total >= 38) return 'score-high';
      if (total >= 28) return 'score-mid';
      return 'score-low';
    }
    if (idea.willingnessToPayScore >= 8) return 'score-high';
    if (idea.willingnessToPayScore >= 5) return 'score-mid';
    return 'score-low';
  }

  private resolveInitialLayout(): LayoutMode {
    try {
      const saved = localStorage.getItem('painpoint-radar-layout');
      if (saved === 'grid' || saved === 'list' || saved === 'table') {
        return saved;
      }
    } catch {
      // Ignore storage errors
    }
    return 'grid';
  }

  onToggleBookmark(id: string): void {
    this.setBusy(id, true);
    this.errorMessage.set(null);

    this.ideaService.toggleBookmark(id).subscribe({
      next: ({ idea: updated }) => {
        this.ideas.update((current) => {
          const mapped = current.map((item) =>
            item._id === updated._id ? updated : item
          );
          return this.activeTab() === 'starred'
            ? mapped.filter((item) => item.isBookmarked)
            : mapped;
        });
        this.starredTotalCount.update((c) =>
          updated.isBookmarked ? c + 1 : Math.max(0, c - 1)
        );
        this.setBusy(id, false);
        this.schedulePreferencesRefresh();
      },
      error: (err) => {
        this.setBusy(id, false);
        this.errorMessage.set(
          err?.error?.error || 'Failed to update bookmark state.'
        );
      },
    });
  }

  isResearchingCompetitors(id: string): boolean {
    return this.researchingIds().has(id);
  }

  onResearchCompetitors(id: string): void {
    if (this.isResearchingCompetitors(id)) return;
    this.researchingIds.update((prev) => new Set(prev).add(id));
    this.errorMessage.set(null);

    this.ideaService
      .researchIdeaCompetitors(id, this.selectedProvider(), this.selectedSearchEngine())
      .subscribe({
        next: (res) => {
          this.ideas.update((current) =>
            current.map((item) => (item._id === res.idea._id ? res.idea : item))
          );
          if (res.usageSummary) {
            this.usageSummary.set(res.usageSummary);
          }
          const count = res.idea.similarProducts?.length ?? 0;
          const platText = res.platformsSearched?.length
            ? ` across ${res.platformsSearched.length} platforms (${res.platformsSearched.slice(0, 4).join(', ')})`
            : '';
          this.statusMessage.set(
            `Competitor research complete: found ${count} verified similar product${count === 1 ? '' : 's'} from ${res.liveSignalsCount} live signals${platText}.${res.unverifiedDropped?.length ? ` Dropped ${res.unverifiedDropped.length} unconfirmed name(s): ${res.unverifiedDropped.join(', ')}.` : ''}`
          );
          this.expandedTableIdeaId.set(res.idea._id);
          this.researchingIds.update((prev) => {
            const next = new Set(prev);
            next.delete(id);
            return next;
          });
        },
        error: (err) => {
          this.researchingIds.update((prev) => {
            const next = new Set(prev);
            next.delete(id);
            return next;
          });
          this.errorMessage.set(
            err?.error?.error || 'Failed to research competitors for this idea.'
          );
        },
      });
  }

  /** Opens the optional "why?" dialog; the reason teaches the preference model. */
  onDeleteIdea(id: string): void {
    this.pendingDeleteId.set(id);
  }

  cancelDelete(): void {
    this.pendingDeleteId.set(null);
  }

  confirmDelete(reason: DeleteReason | null): void {
    const id = this.pendingDeleteId();
    if (!id) return;
    this.pendingDeleteId.set(null);
    this.setBusy(id, true);
    this.errorMessage.set(null);

    const existing = this.ideas().find((i) => i._id === id);
    this.ideaService.deleteIdea(id, reason).subscribe({
      next: ({ deletedId }) => {
        this.ideas.update((current) =>
          current.filter((item) => item._id !== deletedId)
        );
        this.totalIdeasCount.update((c) => Math.max(0, c - 1));
        if (existing?.isBookmarked) {
          this.starredTotalCount.update((c) => Math.max(0, c - 1));
        }
        this.setBusy(id, false);
        this.schedulePreferencesRefresh();
      },
      error: (err) => {
        this.setBusy(id, false);
        this.errorMessage.set(err?.error?.error || 'Failed to delete idea.');
      },
    });
  }

  dismissError(): void {
    this.errorMessage.set(null);
  }

  isIdeaBusy(id: string): boolean {
    return this.busyIds().has(id);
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
    this.errorMessage.set(null);
    this.statusMessage.set(null);
    this.activeTab.set('all');
    this.scanProgress.set({
      stage: 'preparing',
      percent: 5,
      message: `Starting PainPoint Radar scan for "${niche}"...`,
      tavilyCreditsUsed: 0,
      snippetsFound: 0,
    });

    this.stopStreamFn = this.ideaService.streamResearch(
      niche,
      {
        onProgress: (event) => {
          this.scanProgress.set(event);
        },
        onTavilyResults: (incoming) => {
          this.mergeTavilyResults(incoming);
        },
        onComplete: (res) => {
          this.stopStreamFn = null;
          this.ideas.update((current) => [...res.ideas, ...current]);
          this.totalIdeasCount.update((c) => c + res.ideas.length);
          this.isScanning.set(false);
          this.scanProgress.set(null);

          if (res.scanUsage) {
            this.lastScanUsage.set(res.scanUsage);
          }
          if (res.usageSummary) {
            this.usageSummary.set(res.usageSummary);
          } else {
            this.loadUsage();
          }

          const viaNote = res.fallbackUsed
            ? ' via Antigravity CLI (auto-fallback)'
            : res.providerUsed === 'antigravity-cli'
              ? ' via Antigravity CLI'
              : '';
          const platNote = res.platformsSearched?.length
            ? ` across ${res.platformsSearched.length} platforms (${res.platformsSearched.slice(0, 5).join(', ')})`
            : '';
          const stats = res.filterStats;
          const filteredParts = stats
            ? [
                stats.rejectedNoEvidence ? `${stats.rejectedNoEvidence} without valid citations` : '',
                stats.rejectedLowQuality ? `${stats.rejectedLowQuality} low-score` : '',
                stats.duplicates ? `${stats.duplicates} duplicate` : '',
                stats.rejectedUnsupported ? `${stats.rejectedUnsupported} not supported by evidence` : '',
              ].filter(Boolean)
            : [];
          const filteredNote = filteredParts.length ? ` Filtered out: ${filteredParts.join(', ')}.` : '';
          const warningNote = res.warnings?.length ? ` ⚠ ${res.warnings.join(' · ')}` : '';
          this.statusMessage.set(
            `Found ${res.ideas.length} evidence-backed Micro-SaaS opportunities from ${res.snippetsAnalyzed} live signals${platNote} for "${res.niche}"${viaNote}.${filteredNote}${warningNote}`
          );
        },
        onError: (message) => {
          this.stopStreamFn = null;
          this.isScanning.set(false);
          this.scanProgress.set(null);
          this.errorMessage.set(message);
          this.loadUsage();
        },
        onAbort: () => {
          this.stopStreamFn = null;
          this.isScanning.set(false);
          this.scanProgress.set(null);
          this.statusMessage.set('Scan stopped by user.');
          this.loadUsage();
        },
      },
      this.selectedProvider(),
      this.selectedSearchEngine(),
      this.selectedDepth()
    );
  }

  private mergeTavilyResults(incoming: TavilyResult[]): void {
    if (!Array.isArray(incoming) || incoming.length === 0) return;
    this.tavilyResults.update((existing) => {
      const incomingIds = new Set(incoming.map((r) => r._id));
      const remaining = existing.filter((r) => !incomingIds.has(r._id));
      return [...incoming, ...remaining];
    });
  }

  private applyAutoRadarStatus(status: AutoRadarStatus): void {
    this.autoRadar.set(status);

    const finishedRun =
      status.runsCompleted > this.lastKnownAutoRuns ||
      (this.wasAutoRunning && !status.isRunningNow);

    this.lastKnownAutoRuns = status.runsCompleted;
    this.wasAutoRunning = status.isRunningNow;

    if (finishedRun) {
      this.loadIdeas(true);
      this.loadTavilyResults();
      this.loadUsage();
      if (this.showAutoHistory()) {
        this.loadAutoRadarHistory();
      }
    }

    if (status.enabled || status.isRunningNow) {
      this.startAutoPolling();
    } else {
      this.stopAutoPolling();
    }
  }

  private startAutoPolling(): void {
    if (this.autoPollTimer) return;
    this.autoPollTimer = setInterval(() => {
      this.ideaService.getAutoRadarStatus().subscribe({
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

  private setBusy(id: string, busy: boolean): void {
    this.busyIds.update((prev) => {
      const next = new Set(prev);
      if (busy) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  }
}
