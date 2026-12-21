import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IconComponent } from '../components/icon/icon.component';
import { WorkspaceStore } from '../services/workspace.store';

@Component({
  selector: 'app-auto-radar-page',
  standalone: true,
  imports: [CommonModule, FormsModule, IconComponent],
  template: `
    <div class="page">
      <section class="card status-card" [class.on]="ws.autoRadar()?.enabled">
        <div class="card-content status-row">
          <span class="status-icon"><app-icon name="radar" [size]="24" /></span>
          <div class="status-text">
            <div class="status-title">
              <h2>Auto-Radar</h2>
              @if (ws.autoRadar()?.isRunningNow) {
                <span class="badge info"><span class="dot"></span> Running</span>
              } @else if (ws.autoRadar()?.enabled) {
                <span class="badge success"><span class="dot"></span> Active</span>
              } @else {
                <span class="badge">Paused</span>
              }
              @if (ws.autoRadar()?.useAi === false) {
                <span class="badge">No AI</span>
              }
            </div>
            <p class="muted">
              @if (ws.autoRadar()?.isRunningNow) {
                Scanning "{{ ws.autoRadar()?.currentRunningNiche }}"…
              } @else if (ws.autoRadar()?.enabled) {
                {{ ws.autoRadar()?.lastStatus }}
                @if (ws.autoRadar()?.nextRunAt) {
                  · next cycle {{ ws.autoRadar()?.nextRunAt | date: 'shortTime' }}
                }
              } @else {
                Switch on to discover ideas continuously across industries using free sources (0 Tavily credits).
              }
            </p>
          </div>
          <div class="status-actions">
            @if (ws.autoRadar()?.enabled && !ws.autoRadar()?.isRunningNow) {
              <button type="button" class="btn btn-outline btn-sm" (click)="ws.runAutoRadarNow()">
                <app-icon name="play" [size]="14" /> Run now
              </button>
            }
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
        </div>
        @if (ws.autoRadar()?.enabled && ws.autoRadar()?.lastAiRationale) {
          <div class="card-content insight">
            <strong>{{ ws.autoRadar()?.lastIndustry || 'AI insight' }}:</strong>
            {{ ws.autoRadar()?.lastAiRationale }}
          </div>
        }
        @if (ws.autoRadar()?.lastError) {
          <div class="card-content error-line">
            <app-icon name="alert" [size]="16" /> Last run: {{ ws.autoRadar()?.lastError }}
          </div>
        }
      </section>

      <div class="page-grid">
        <section class="card">
          <div class="card-header">
            <div>
              <h2>Configuration</h2>
              <p>Changes apply from the next run.</p>
            </div>
          </div>
          <div class="card-content config">
            <div class="field">
              <span class="field-label">Analysis mode</span>
              <div class="option-tiles">
                <button
                  type="button"
                  class="option-tile"
                  [class.active]="ws.autoRadar()?.useAi !== false"
                  (click)="ws.selectAutoRadarUseAi(true)"
                >
                  <strong>With AI</strong>
                  <span>AI picks trends, synthesizes pitches &amp; fact-checks</span>
                </button>
                <button
                  type="button"
                  class="option-tile"
                  [class.active]="ws.autoRadar()?.useAi === false"
                  (click)="ws.selectAutoRadarUseAi(false)"
                >
                  <strong>Without AI (Raw threads)</strong>
                  <span>0 AI tokens · saves unvetted threads only (not fact-checked or sellability-scored)</span>
                </button>
              </div>
            </div>

            <div class="field">
              <span class="field-label">Discovery mode</span>
              <div class="option-tiles">
                <button
                  type="button"
                  class="option-tile"
                  [class.active]="ws.autoRadar()?.discoveryMode !== 'watchlist'"
                  (click)="ws.selectDiscoveryMode('ai-dynamic')"
                >
                  <strong>{{ ws.autoRadar()?.useAi === false ? 'Auto-discover (no AI)' : 'AI dynamic' }}</strong>
                  <span>
                    {{
                      ws.autoRadar()?.useAi === false
                        ? 'Rotates across 12 SMB industries & topics with zero AI'
                        : 'Picks trending industries, weighted by what you like'
                    }}
                  </span>
                </button>
                <button
                  type="button"
                  class="option-tile"
                  [class.active]="ws.autoRadar()?.discoveryMode === 'watchlist'"
                  (click)="ws.selectDiscoveryMode('watchlist')"
                >
                  <strong>Watchlist</strong>
                  <span>Cycles through niches you choose</span>
                </button>
              </div>
            </div>

            <div class="field">
              <span class="field-label">Schedule</span>
              <p class="field-hint">
                Continuous while on: each cycle starts about {{ ws.autoRadar()?.cooldownSeconds ?? 60 }}s after the last
                one ends, and waits longer after errors.
              </p>
            </div>

            @if (ws.autoRadar()?.discoveryMode === 'watchlist') {
              <div class="field">
                <span class="field-label">Watchlist</span>
                <div class="chip-row">
                  @for (niche of ws.autoRadar()?.niches ?? []; track niche) {
                    <span class="chip" [class.accent]="ws.autoRadar()?.nextNiche === niche">
                      {{ niche }}
                      @if ((ws.autoRadar()?.niches?.length ?? 0) > 1) {
                        <button
                          type="button"
                          (click)="ws.removeWatchlistNiche(niche)"
                          [attr.aria-label]="'Remove ' + niche"
                        >
                          &times;
                        </button>
                      }
                    </span>
                  }
                </div>
                <form class="add-row" (ngSubmit)="ws.addWatchlistNiche()">
                  <input
                    class="input"
                    name="newWatchlistNiche"
                    [ngModel]="ws.newWatchlistNiche()"
                    (ngModelChange)="ws.newWatchlistNiche.set($event)"
                    placeholder="Add a niche"
                    autocomplete="off"
                  />
                  <button type="submit" class="btn btn-outline" [disabled]="ws.newWatchlistNiche().trim().length < 2">
                    <app-icon name="plus" [size]="16" /> Add
                  </button>
                </form>
              </div>
            } @else if ((ws.autoRadar()?.recentAutoNiches?.length ?? 0) > 0) {
              <div class="field">
                <span class="field-label">Recently discovered by AI</span>
                <div class="chip-row">
                  @for (niche of (ws.autoRadar()?.recentAutoNiches ?? []).slice(0, 10); track niche) {
                    <span class="chip" [class.accent]="ws.autoRadar()?.lastNiche === niche">{{ niche }}</span>
                  }
                </div>
              </div>
            }

            <p class="field-hint">Auto-Radar uses the search source and AI provider from Settings.</p>
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <div>
              <h2>Run history</h2>
              <p>{{ ws.autoRadar()?.runsCompleted ?? 0 }} runs completed</p>
            </div>
            <button type="button" class="icon-btn" (click)="ws.loadAutoRadarHistory()" aria-label="Refresh history">
              <app-icon name="refresh" [size]="18" />
            </button>
          </div>
          @if (ws.isLoadingHistory() && ws.autoRadarHistory().length === 0) {
            <div class="card-content muted">Loading…</div>
          } @else if (ws.autoRadarHistory().length === 0) {
            <div class="empty">
              <span class="empty-icon"><app-icon name="history" /></span>
              <p>No runs recorded yet.</p>
            </div>
          } @else {
            <div class="list">
              @for (log of ws.autoRadarHistory(); track log._id) {
                <div class="list-item">
                  <div class="list-main">
                    <strong>{{ log.industry || 'Watchlist' }}{{ log.niche ? ' · ' + log.niche : '' }}</strong>
                    <span>
                      {{ log.ideasSaved }} saved · {{ log.snippetsFound }} threads
                      @if (log.provider === 'no-ai') {
                        · No-AI
                      }
                      @if (log.filterNote) {
                        · filtered: {{ log.filterNote }}
                      } @else if (log.duplicatesFiltered) {
                        · {{ log.duplicatesFiltered }} filtered
                      }
                      · {{ log.createdAt | date: 'MMM d, h:mm a' }}
                    </span>
                  </div>
                  <span
                    class="badge"
                    [class.success]="log.status === 'success'"
                    [class.danger]="log.status === 'error'"
                    [class.warn]="log.status === 'skipped' || log.status === 'stopped'"
                  >
                    {{ log.status }}
                  </span>
                </div>
              }
            </div>
          }
        </section>
      </div>
    </div>
  `,
  styles: [
    `
      .status-card.on {
        border-color: color-mix(in srgb, var(--accent-blue) 40%, var(--border-subtle));
      }
      .status-row {
        display: flex;
        align-items: center;
        gap: 16px;
        flex-wrap: wrap;
      }
      .status-icon {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 48px;
        height: 48px;
        border-radius: 14px;
        background: var(--accent-blue-soft);
        color: var(--accent-blue);
      }
      .status-text {
        flex: 1;
        min-width: 220px;
      }
      .status-title {
        display: flex;
        align-items: center;
        gap: 10px;
      }
      .status-title h2 {
        margin: 0;
        font-size: 1.05rem;
      }
      .status-text p {
        margin: 4px 0 0;
        font-size: 0.84rem;
      }
      .status-actions {
        display: flex;
        align-items: center;
        gap: 12px;
      }
      .insight,
      .error-line {
        border-top: 1px solid var(--border-subtle);
        font-size: 0.85rem;
        line-height: 1.5;
      }
      .error-line {
        display: flex;
        gap: 8px;
        align-items: center;
        color: var(--danger-text);
      }
      .config {
        display: flex;
        flex-direction: column;
        gap: 20px;
      }
      .add-row {
        display: flex;
        gap: 8px;
        margin-top: 4px;
      }
      @media (max-width: 640px) {
        .status-text {
          min-width: 0;
          flex-basis: calc(100% - 64px);
        }
        .status-actions {
          width: 100%;
          justify-content: space-between;
        }
      }
    `,
  ],
})
export class AutoRadarPage implements OnInit {
  readonly ws = inject(WorkspaceStore);

  ngOnInit(): void {
    this.ws.loadAutoRadar();
    this.ws.loadAutoRadarHistory();
  }
}
