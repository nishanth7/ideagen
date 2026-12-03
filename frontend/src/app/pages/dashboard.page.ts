import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { IconComponent } from '../components/icon/icon.component';
import { WorkspaceStore } from '../services/workspace.store';

@Component({
  selector: 'app-dashboard-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, IconComponent],
  template: `
    <div class="page">
      <section class="kpi-grid" aria-label="Key numbers">
        <a class="card kpi" routerLink="/ideas">
          <div class="kpi-top">
            <span>Ideas in vault</span><span class="kpi-icon"><app-icon name="bulb" [size]="18" /></span>
          </div>
          <span class="kpi-value">{{ ws.allIdeasCount() | number }}</span>
          <span class="kpi-sub">Evidence-backed opportunities</span>
        </a>
        <a class="card kpi" routerLink="/starred">
          <div class="kpi-top">
            <span>Starred</span><span class="kpi-icon amber"><app-icon name="star" [size]="18" /></span>
          </div>
          <span class="kpi-value">{{ ws.starredTotalCount() | number }}</span>
          <span class="kpi-sub">Your shortlist</span>
        </a>
        <a class="card kpi" routerLink="/signals">
          <div class="kpi-top">
            <span>Signals captured</span><span class="kpi-icon green"><app-icon name="signals" [size]="18" /></span>
          </div>
          <span class="kpi-value">{{ ws.tavilyResults().length | number }}</span>
          <span class="kpi-sub">Threads & reviews analysed</span>
        </a>
        <a class="card kpi" routerLink="/settings">
          <div class="kpi-top">
            <span>AI tokens used</span><span class="kpi-icon violet"><app-icon name="chip" [size]="18" /></span>
          </div>
          <span class="kpi-value">{{ compact(ws.usageSummary()?.tracked?.geminiTotalTokensTotal ?? 0) }}</span>
          <span class="kpi-sub">{{ ws.usageSummary()?.tracked?.tavilyCreditsTotal ?? 0 }} Tavily credits</span>
        </a>
      </section>

      <div class="page-grid">
        <div class="stack">
          <section class="card">
            <div class="card-header">
              <div>
                <h2>Quick scan</h2>
                <p>Mine Reddit, Hacker News, GitHub, App Store and more for one niche.</p>
              </div>
            </div>
            <form class="card-content quick-scan" (ngSubmit)="scan()">
              <div class="input-icon">
                <app-icon name="search" [size]="18" />
                <input
                  class="input input-lg"
                  name="niche"
                  [ngModel]="niche()"
                  (ngModelChange)="niche.set($event)"
                  placeholder="e.g. Dental clinics, Shopify merchants…"
                  autocomplete="off"
                  [disabled]="ws.isScanning()"
                />
              </div>
              @if (ws.isScanning()) {
                <a class="btn btn-outline btn-lg" routerLink="/discover">View running scan</a>
              } @else {
                <button type="submit" class="btn btn-primary btn-lg" [disabled]="!niche().trim()">
                  <app-icon name="play" [size]="16" /> Scan
                </button>
              }
            </form>
            <div class="card-content chip-row quick-chips">
              @for (chip of ws.quickNiches; track chip) {
                <button
                  type="button"
                  class="chip clickable"
                  [disabled]="ws.isScanning()"
                  (click)="niche.set(chip); scan()"
                >
                  {{ chip }}
                </button>
              }
            </div>
          </section>

          <section class="card">
            <div class="card-header">
              <div>
                <h2>{{ ws.preferences()?.active ? 'Top picks for you' : 'Highest-scoring ideas' }}</h2>
                <p>
                  {{
                    ws.preferences()?.active
                      ? 'Ranked by your personal fit'
                      : 'Star or delete a few ideas to personalise this list'
                  }}
                </p>
              </div>
              <a class="btn btn-ghost btn-sm" routerLink="/ideas">View all <app-icon name="arrow" [size]="16" /></a>
            </div>
            @if (ws.topIdeas().length === 0) {
              <div class="empty">
                <span class="empty-icon"><app-icon name="bulb" /></span>
                <h3>No ideas yet</h3>
                <p>Run your first scan or switch on Auto-Radar to start filling the vault.</p>
                <a class="btn btn-primary" routerLink="/discover">Start discovering</a>
              </div>
            } @else {
              <div class="list">
                @for (idea of ws.topIdeas(); track idea._id) {
                  <div class="list-item top-idea">
                    <span class="score-chip" [ngClass]="ws.getScoreClass(idea)">
                      {{ idea.validationScorecard?.totalScore ?? idea.willingnessToPayScore }}
                    </span>
                    <div class="list-main">
                      <strong [title]="idea.problemSummary">{{ idea.proposedMicroSaaS || idea.problemSummary }}</strong>
                      <span>{{ idea.industry || idea.niche }}</span>
                    </div>
                    @if (idea.personalFit !== null && idea.personalFit !== undefined) {
                      <span class="badge info" [title]="(idea.personalFitReasons || []).join('; ')"
                        >Fit {{ idea.personalFit }}%</span
                      >
                    }
                    <button
                      type="button"
                      class="icon-btn star-btn"
                      [class.on]="idea.isBookmarked"
                      [disabled]="ws.isIdeaBusy(idea._id)"
                      (click)="ws.toggleBookmark(idea._id)"
                      [attr.aria-label]="idea.isBookmarked ? 'Unstar' : 'Star'"
                    >
                      <app-icon name="star" [size]="18" />
                    </button>
                  </div>
                }
              </div>
            }
          </section>
        </div>

        <div class="stack">
          <section class="card">
            <div class="card-header">
              <div>
                <h2>Auto-Radar</h2>
                <p>{{ autoRadarLine() }}</p>
              </div>
              <button
                type="button"
                role="switch"
                class="switch"
                [class.on]="ws.autoRadar()?.enabled"
                [attr.aria-checked]="ws.autoRadar()?.enabled ?? false"
                [disabled]="ws.isTogglingAuto()"
                (click)="ws.toggleAutoRadar()"
                aria-label="Toggle Auto-Radar"
              ></button>
            </div>
            <div class="card-content">
              <dl class="kv">
                <dt>Status</dt>
                <dd>
                  @if (ws.autoRadar()?.isRunningNow) {
                    <span class="badge info">Running</span>
                  } @else if (ws.autoRadar()?.enabled) {
                    <span class="badge success">Active</span>
                  } @else {
                    <span class="badge">Paused</span>
                  }
                </dd>
                <dt>Runs completed</dt>
                <dd>{{ ws.autoRadar()?.runsCompleted ?? 0 }}</dd>
                @if (ws.autoRadar()?.enabled && ws.autoRadar()?.nextRunAt) {
                  <dt>Next run</dt>
                  <dd>{{ ws.autoRadar()?.nextRunAt | date: 'shortTime' }}</dd>
                }
              </dl>
            </div>
            <div class="card-actions">
              <a class="btn btn-outline btn-sm" routerLink="/auto-radar">Configure</a>
            </div>
          </section>

          <section class="card">
            <div class="card-header">
              <div>
                <h2>Learning</h2>
                <p>
                  @if (ws.preferences(); as p) {
                    @if (p.active) {
                      Personalising from {{ p.labels.positives }} stars and {{ p.labels.negatives }} deletes
                    } @else {
                      {{ p.labels.positives + p.labels.negatives }} of {{ p.labels.minNeeded }} signals needed
                    }
                  } @else {
                    Learns from your stars, deletes and searches
                  }
                </p>
              </div>
              <span class="kpi-icon violet"><app-icon name="sparkles" [size]="18" /></span>
            </div>
            <div class="card-content">
              @if (ws.preferences()?.likedMarkets?.length) {
                <div class="chip-row">
                  @for (m of ws.preferences()!.likedMarkets.slice(0, 6); track m.label) {
                    <span class="chip positive">{{ m.label }}</span>
                  }
                </div>
              } @else {
                <p class="muted small">Star ideas you like so the radar can find more of them.</p>
              }
            </div>
            <div class="card-actions">
              <a class="btn btn-outline btn-sm" routerLink="/insights">See insights</a>
            </div>
          </section>
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      .quick-scan {
        display: flex;
        gap: 10px;
        padding-bottom: 12px;
      }
      .quick-chips {
        padding-top: 0;
      }
      .top-idea {
        gap: 14px;
      }
      .score-chip {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 40px;
        height: 30px;
        border-radius: 8px;
        font-size: 0.82rem;
        font-weight: 700;
        background: var(--score-low-bg);
        color: var(--score-low-text);
      }
      .score-chip.score-high {
        background: var(--score-high-bg);
        color: var(--score-high-text);
      }
      .score-chip.score-mid {
        background: var(--score-mid-bg);
        color: var(--score-mid-text);
      }
      .star-btn.on {
        color: var(--star-active);
      }
      .small {
        margin: 0;
        font-size: 0.84rem;
      }
      @media (max-width: 640px) {
        .quick-scan {
          flex-direction: column;
        }
      }
    `,
  ],
})
export class DashboardPage implements OnInit {
  readonly ws = inject(WorkspaceStore);
  private readonly router = inject(Router);
  readonly niche = signal('');

  ngOnInit(): void {
    this.ws.loadTopIdeas();
    this.ws.loadCounts();
  }

  scan(): void {
    const niche = this.niche().trim();
    if (!niche) return;
    this.ws.startScan(niche);
    this.router.navigate(['/discover']);
  }

  autoRadarLine(): string {
    const ar = this.ws.autoRadar();
    if (!ar) return 'Scheduled discovery';
    if (ar.isRunningNow) return `Scanning "${ar.currentRunningNiche}"…`;
    if (ar.enabled) {
      return ar.discoveryMode === 'watchlist'
        ? `Next: ${ar.nextNiche}`
        : `AI picks a fresh niche every ${ar.intervalMinutes} min`;
    }
    return 'Off. Switch on for hands-off discovery.';
  }

  compact(n: number): string {
    return new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
  }
}
