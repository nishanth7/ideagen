import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../components/icon/icon.component';
import { WorkspaceStore } from '../services/workspace.store';

@Component({
  selector: 'app-insights-page',
  standalone: true,
  imports: [CommonModule, RouterLink, IconComponent],
  template: `
    <div class="page">
      @if (ws.preferences(); as p) {
        <section class="card banner" [class.active]="p.active">
          <div class="card-content banner-row">
            <span class="kpi-icon violet big"><app-icon name="sparkles" [size]="22" /></span>
            <div class="banner-text">
              <h2>{{ p.active ? 'Personalisation is on' : 'Still learning your taste' }}</h2>
              <p class="muted">
                @if (p.active) {
                  Ideas are scored for fit, scans follow your preferences and Auto-Radar favours markets you like.
                } @else {
                  Star or delete {{ p.labels.minNeeded - p.labels.positives - p.labels.negatives }} more idea(s) to
                  switch on personal ranking.
                }
              </p>
            </div>
            <div class="banner-actions">
              <button
                type="button"
                class="btn btn-outline btn-sm"
                [disabled]="ws.learningBusy()"
                (click)="ws.recomputeLearning()"
              >
                <app-icon name="refresh" [size]="15" /> Recompute
              </button>
              <button
                type="button"
                class="btn btn-ghost btn-sm"
                [disabled]="ws.learningBusy()"
                (click)="ws.resetLearning()"
              >
                Reset
              </button>
            </div>
          </div>
          @if (!p.active) {
            <div class="card-content">
              <div class="progress">
                <div [style.width.%]="((p.labels.positives + p.labels.negatives) / p.labels.minNeeded) * 100"></div>
              </div>
            </div>
          }
        </section>

        <section class="kpi-grid">
          <div class="card kpi">
            <div class="kpi-top">
              <span>Stars</span><span class="kpi-icon amber"><app-icon name="star" [size]="18" /></span>
            </div>
            <span class="kpi-value">{{ p.labels.positives }}</span>
            <span class="kpi-sub">"More like this"</span>
          </div>
          <div class="card kpi">
            <div class="kpi-top">
              <span>Deletes learned</span><span class="kpi-icon"><app-icon name="trash" [size]="18" /></span>
            </div>
            <span class="kpi-value">{{ p.labels.negatives }}</span>
            <span class="kpi-sub">"Less like this"</span>
          </div>
          <div class="card kpi">
            <div class="kpi-top">
              <span>Actions logged</span><span class="kpi-icon green"><app-icon name="history" [size]="18" /></span>
            </div>
            <span class="kpi-value">{{ p.eventsCount }}</span>
            <span class="kpi-sub">Scans, opens, clicks</span>
          </div>
          <div class="card kpi">
            <div class="kpi-top">
              <span>Ideas scored</span><span class="kpi-icon violet"><app-icon name="sparkles" [size]="18" /></span>
            </div>
            <span class="kpi-value">{{ p.personalizedIdeas }}</span>
            <span class="kpi-sub">With a fit score</span>
          </div>
        </section>

        <div class="page-grid-even">
          <section class="card">
            <div class="card-header"><h2>Markets you like</h2></div>
            <div class="card-content chip-row">
              @for (m of p.likedMarkets; track m.label) {
                <span class="chip positive">{{ m.label }}</span>
              } @empty {
                <p class="muted small">Star a few ideas to teach this.</p>
              }
            </div>
          </section>

          <section class="card">
            <div class="card-header"><h2>Markets you avoid</h2></div>
            <div class="card-content chip-row">
              @for (m of p.dislikedMarkets; track m.label) {
                <span class="chip negative">{{ m.label }}</span>
              } @empty {
                <p class="muted small">Nothing yet. Delete with "Not my market" to teach this.</p>
              }
            </div>
          </section>

          <section class="card">
            <div class="card-header"><h2>Your recent searches</h2></div>
            <div class="card-content chip-row">
              @for (q of p.recentSearches; track q.label) {
                <span class="chip">{{ q.label }}{{ q.count > 1 ? ' ×' + q.count : '' }}</span>
              } @empty {
                <p class="muted small">No manual scans yet. <a routerLink="/discover">Run one</a>.</p>
              }
            </div>
          </section>

          <section class="card">
            <div class="card-header"><h2>Why you delete ideas</h2></div>
            <div class="card-content">
              @if (p.labels.negatives) {
                <div class="bars">
                  @for (opt of ws.deleteReasonOptions; track opt.value) {
                    <div class="bar-row">
                      <span class="bar-label">{{ opt.label }}</span>
                      <div class="bar"><div [style.width.%]="barWidth(ws.reasonCount(opt.value))"></div></div>
                      <span class="bar-value">{{ ws.reasonCount(opt.value) }}</span>
                    </div>
                  }
                </div>
              } @else {
                <p class="muted small">Pick a reason when deleting to teach this.</p>
              }
            </div>
          </section>
        </div>

        <section class="card">
          <div class="card-header">
            <div>
              <h2>Rules applied to new scans</h2>
              <p>Added to every AI prompt and used by the filters.</p>
            </div>
          </div>
          @if (p.rules.length || p.adapt.minSolo || p.adapt.minEvidence) {
            <div class="list">
              @for (rule of p.rules; track rule) {
                <div class="list-item rule">
                  <app-icon name="check" [size]="16" /><span>{{ rule }}</span>
                </div>
              }
              @if (p.adapt.minSolo) {
                <div class="list-item rule">
                  <app-icon name="filter" [size]="16" /><span
                    >Minimum solo-buildability raised to {{ p.adapt.minSolo }}/10.</span
                  >
                </div>
              }
              @if (p.adapt.minEvidence) {
                <div class="list-item rule">
                  <app-icon name="filter" [size]="16" /><span
                    >Minimum evidence score raised to {{ p.adapt.minEvidence }}/10.</span
                  >
                </div>
              }
            </div>
          } @else {
            <div class="card-content muted small">No rules yet. They appear once a delete reason is used twice.</div>
          }
        </section>
      } @else {
        <div class="card empty">
          <span class="empty-icon"><app-icon name="sparkles" /></span>
          <h3>Loading insights…</h3>
        </div>
      }

      <section class="card">
        <div class="card-header"><h2>How learning works</h2></div>
        <div class="card-content how">
          <div><strong>Star</strong><span>Strong "more like this" for the idea's market, scores and topic.</span></div>
          <div>
            <strong>Delete with a reason</strong
            ><span>"Less like this". The idea never comes back, and reasons tune the rules.</span>
          </div>
          <div><strong>Scan a niche</strong><span>Shows interest in that market.</span></div>
          <div><strong>Open details, click sources</strong><span>Small interest signals.</span></div>
        </div>
      </section>
    </div>
  `,
  styles: [
    `
      .banner.active {
        border-color: color-mix(in srgb, #7c3aed 35%, var(--border-subtle));
      }
      .banner-row {
        display: flex;
        align-items: center;
        gap: 16px;
        flex-wrap: wrap;
      }
      .big {
        width: 48px;
        height: 48px;
        border-radius: 14px;
      }
      .banner-text {
        flex: 1;
        min-width: 220px;
      }
      .banner-text h2 {
        margin: 0;
        font-size: 1.02rem;
      }
      .banner-text p {
        margin: 4px 0 0;
        font-size: 0.84rem;
        line-height: 1.5;
      }
      .banner-actions {
        display: flex;
        gap: 8px;
      }
      .small {
        margin: 0;
        font-size: 0.84rem;
      }
      .bars {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .bar-row {
        display: grid;
        grid-template-columns: 150px minmax(0, 1fr) 28px;
        align-items: center;
        gap: 10px;
        font-size: 0.82rem;
      }
      .bar {
        height: 8px;
        border-radius: 999px;
        background: var(--bg-subtle);
        overflow: hidden;
      }
      .bar > div {
        height: 100%;
        border-radius: inherit;
        background: var(--danger-text);
        opacity: 0.75;
      }
      .bar-value {
        text-align: right;
        font-weight: 700;
      }
      .rule {
        align-items: flex-start;
        font-size: 0.86rem;
        line-height: 1.5;
      }
      .rule app-icon {
        margin-top: 3px;
        color: var(--score-high-text);
      }
      .how {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 16px;
      }
      .how div {
        display: flex;
        flex-direction: column;
        gap: 4px;
        font-size: 0.84rem;
      }
      .how span {
        color: var(--text-secondary);
        line-height: 1.45;
      }
      @media (max-width: 900px) {
        .how {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
      }
      @media (max-width: 640px) {
        .how {
          grid-template-columns: minmax(0, 1fr);
        }
        .bar-row {
          grid-template-columns: 110px minmax(0, 1fr) 24px;
        }
        .banner-text {
          min-width: 0;
          flex-basis: calc(100% - 64px);
        }
      }
    `,
  ],
})
export class InsightsPage implements OnInit {
  readonly ws = inject(WorkspaceStore);

  ngOnInit(): void {
    this.ws.loadPreferences();
  }

  barWidth(count: number): number {
    const p = this.ws.preferences();
    const max = Math.max(1, ...Object.values(p?.reasonCounts ?? {}));
    return (count / max) * 100;
  }
}
