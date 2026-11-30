import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IdeaCardComponent } from './components/idea-card/idea-card.component';
import { IdeaSkeletonComponent } from './components/idea-skeleton/idea-skeleton.component';
import { ServerStatusComponent } from './components/server-status/server-status.component';
import { TavilyCardComponent } from './components/tavily-card/tavily-card.component';
import {
  AiProviderChoice,
  AutoRadarStatus,
  DiscoveryModeChoice,
  Idea,
  ScanProgressEvent,
  ScanUsage,
  SearchEngineChoice,
  TavilyResult,
  UsageSummary,
} from './models/idea.model';
import { IdeaService } from './services/idea.service';
import { ThemeService } from './services/theme.service';

export type VaultTab = 'all' | 'starred' | 'tavily';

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

  readonly nicheQuery = signal('');
  readonly activeTab = signal<VaultTab>('all');
  readonly ideas = signal<Idea[]>([]);
  readonly tavilyResults = signal<TavilyResult[]>([]);
  readonly isLoadingList = signal(false);
  readonly isScanning = signal(false);
  readonly busyIds = signal<Set<string>>(new Set());
  readonly errorMessage = signal<string | null>(null);
  readonly statusMessage = signal<string | null>(null);

  readonly scanProgress = signal<ScanProgressEvent | null>(null);
  readonly lastScanUsage = signal<ScanUsage | null>(null);
  readonly usageSummary = signal<UsageSummary | null>(null);
  readonly selectedProvider = signal<AiProviderChoice>('auto');
  readonly selectedSearchEngine = signal<SearchEngineChoice>('free');
  readonly autoRadar = signal<AutoRadarStatus | null>(null);
  readonly isTogglingAuto = signal(false);
  readonly newWatchlistNiche = signal('');
  readonly showServerPanel = signal(this.readServerPanelPreference());
  private providerManuallyPicked = false;
  private searchEngineManuallyPicked = false;

  readonly searchEngineOptions: Array<{ id: SearchEngineChoice; label: string }> = [
    { id: 'free', label: 'Free Web (0 credits)' },
    { id: 'tavily', label: 'Tavily API' },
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

  private stopStreamFn: (() => void) | null = null;
  private autoPollTimer: ReturnType<typeof setInterval> | null = null;
  private lastKnownAutoRuns = 0;
  private wasAutoRunning = false;

  readonly starredCount = computed(
    () => this.ideas().filter((idea) => idea.isBookmarked).length
  );

  readonly displayedIdeas = computed(() => {
    const list = this.ideas();
    return this.activeTab() === 'starred'
      ? list.filter((idea) => idea.isBookmarked)
      : list;
  });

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
    this.loadIdeas();
    this.loadTavilyResults();
    this.loadUsage();
    this.loadAutoRadar();
  }

  ngOnDestroy(): void {
    this.stopStreamFn?.();
    this.stopAutoPolling();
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

  loadIdeas(): void {
    this.isLoadingList.set(true);
    this.errorMessage.set(null);

    this.ideaService.getIdeas().subscribe({
      next: ({ ideas }) => {
        this.ideas.set(ideas);
        this.isLoadingList.set(false);
      },
      error: (err) => {
        this.isLoadingList.set(false);
        this.errorMessage.set(
          err?.error?.error ||
            'Could not reach the PainPoint Radar backend API (/api). Make sure the backend server is running.'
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

  loadTavilyResults(): void {
    this.ideaService.getTavilyResults().subscribe({
      next: ({ results }) => {
        this.tavilyResults.set(results);
      },
      error: () => {
        // Keep silent if backend is unreachable (loadIdeas already shows connectivity error)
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
          err?.error?.error || 'Failed to delete Tavily result.'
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
    this.activeTab.set(tab);
  }

  onToggleBookmark(id: string): void {
    this.setBusy(id, true);
    this.errorMessage.set(null);

    this.ideaService.toggleBookmark(id).subscribe({
      next: ({ idea: updated }) => {
        this.ideas.update((current) =>
          current.map((item) => (item._id === updated._id ? updated : item))
        );
        this.setBusy(id, false);
      },
      error: (err) => {
        this.setBusy(id, false);
        this.errorMessage.set(
          err?.error?.error || 'Failed to update bookmark state.'
        );
      },
    });
  }

  onDeleteIdea(id: string): void {
    this.setBusy(id, true);
    this.errorMessage.set(null);

    this.ideaService.deleteIdea(id).subscribe({
      next: ({ deletedId }) => {
        this.ideas.update((current) =>
          current.filter((item) => item._id !== deletedId)
        );
        this.setBusy(id, false);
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
          this.statusMessage.set(
            `Found ${res.ideas.length} Micro-SaaS opportunities from ${res.snippetsAnalyzed} live pain-point threads for "${res.niche}"${viaNote}.`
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
      this.selectedSearchEngine()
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
      this.loadIdeas();
      this.loadTavilyResults();
      this.loadUsage();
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
