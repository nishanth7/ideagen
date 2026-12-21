import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../components/icon/icon.component';
import { IdeaCollectionComponent } from '../components/idea-collection/idea-collection.component';
import { LayoutToggleComponent } from '../components/layout-toggle/layout-toggle.component';
import { ScanOptionsComponent } from '../components/scan-options/scan-options.component';
import { WorkspaceStore } from '../services/workspace.store';

@Component({
  selector: 'app-discover-page',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    IconComponent,
    IdeaCollectionComponent,
    LayoutToggleComponent,
    ScanOptionsComponent,
  ],
  template: `
    <div class="page">
      <section class="card">
        <form class="card-content scan-bar" (ngSubmit)="ws.isScanning() ? ws.stopScan() : ws.startScan()">
          <div class="input-icon">
            <app-icon name="search" [size]="18" />
            <input
              class="input input-lg"
              name="nicheQuery"
              [ngModel]="ws.nicheQuery()"
              (ngModelChange)="ws.nicheQuery.set($event)"
              placeholder="Enter a B2B workflow niche, e.g. receipt chasing, Shopify returns, HVAC estimating"
              autocomplete="off"
              aria-label="Target niche"
              [disabled]="ws.isScanning()"
            />
          </div>
          @if (ws.isScanning()) {
            <button type="submit" class="btn btn-danger-soft btn-lg">
              <app-icon name="stop" [size]="16" /> Stop scan
            </button>
          } @else {
            <button type="submit" class="btn btn-primary btn-lg" [disabled]="!ws.nicheQuery().trim()">
              <app-icon name="play" [size]="16" /> Scan market
            </button>
          }
        </form>
        <div class="card-content chip-row quick">
          <span class="field-label">Try:</span>
          @for (chip of ws.quickNiches; track chip) {
            <button
              type="button"
              class="chip clickable"
              [class.accent]="ws.nicheQuery().trim().toLowerCase() === chip.toLowerCase()"
              [disabled]="ws.isScanning()"
              (click)="ws.startScan(chip)"
            >
              {{ chip }}
            </button>
          }
        </div>
        <details class="options" [open]="optionsOpen">
          <summary>
            <app-icon name="filter" [size]="16" />
            Scan options
            <span class="muted summary-hint">{{ optionsSummary() }}</span>
          </summary>
          <div class="card-content">
            <app-scan-options />
          </div>
        </details>
      </section>

      @if (ws.isScanning() && ws.scanProgress(); as progress) {
        <section class="card" aria-live="polite">
          <div class="card-header">
            <div class="progress-title">
              <span class="pulse"></span>
              <h2>{{ progress.message }}</h2>
            </div>
            <strong class="progress-percent">{{ progress.percent }}%</strong>
          </div>
          <div class="card-content progress-body">
            <div
              class="progress"
              role="progressbar"
              [attr.aria-valuenow]="progress.percent"
              aria-valuemin="0"
              aria-valuemax="100"
            >
              <div [style.width.%]="progress.percent"></div>
            </div>
            <div class="steps">
              <div
                class="step"
                [class.active]="ws.isStageActive('searching')"
                [class.done]="ws.isStageDone('searching')"
              >
                <span class="step-num">1</span> Collect signals
              </div>
              <div
                class="step"
                [class.active]="ws.isStageActive('analyzing')"
                [class.done]="ws.isStageDone('analyzing')"
              >
                <span class="step-num">2</span> AI synthesis & checks
              </div>
              <div class="step" [class.active]="ws.isStageActive('saving')" [class.done]="ws.isStageDone('saving')">
                <span class="step-num">3</span> Save to vault
              </div>
            </div>
            <div class="chip-row">
              <span class="badge">{{ progress.snippetsFound ?? 0 }} threads</span>
              <span class="badge">{{ progress.tavilyCreditsUsed ?? 0 }} Tavily credits</span>
            </div>
          </div>
        </section>
      }

      <section class="stack results">
        <div class="section-head">
          <div>
            <h2>{{ ws.lastScanNiche() ? 'Results for "' + ws.lastScanNiche() + '"' : 'Latest scan results' }}</h2>
            @if (ws.lastScanSummary()) {
              <p class="muted summary">{{ ws.lastScanSummary() }}</p>
            }
          </div>
          @if (ws.lastScanIdeas().length) {
            <app-layout-toggle />
          }
        </div>

        @if (ws.isScanning() || ws.lastScanIdeas().length) {
          <app-idea-collection
            [ideas]="ws.lastScanIdeas()"
            [layout]="ws.effectiveLayout()"
            [loading]="ws.isScanning()"
          />
        } @else {
          <div class="card empty">
            <span class="empty-icon"><app-icon name="search" /></span>
            @if (ws.lastScanNiche()) {
              <h3>No new ideas this time</h3>
              <p>
                Everything found was filtered out as weak, duplicate or similar to ideas you deleted. Try a narrower
                niche or another source.
              </p>
            } @else {
              <h3>Start with a niche</h3>
              <p>New ideas from your scan appear here. Everything is also saved to your vault.</p>
              <a class="btn btn-outline" routerLink="/ideas">Open the vault</a>
            }
          </div>
        }
      </section>
    </div>
  `,
  styles: [
    `
      .scan-bar {
        display: flex;
        gap: 10px;
        padding-bottom: 12px;
      }
      .quick {
        padding-top: 0;
        align-items: center;
      }
      .options {
        border-top: 1px solid var(--border-subtle);
      }
      .options summary {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 14px 20px;
        cursor: pointer;
        font-size: 0.86rem;
        font-weight: 600;
        list-style: none;
      }
      .options summary::-webkit-details-marker {
        display: none;
      }
      .summary-hint {
        font-weight: 500;
        font-size: 0.8rem;
        margin-left: auto;
      }
      .options[open] summary {
        border-bottom: 1px solid var(--border-subtle);
      }
      .progress-title {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
      }
      .progress-title h2 {
        font-size: 0.92rem;
      }
      .progress-percent {
        font-size: 1.1rem;
        color: var(--accent-blue);
      }
      .progress-body {
        display: flex;
        flex-direction: column;
        gap: 14px;
      }
      .pulse {
        width: 10px;
        height: 10px;
        border-radius: 50%;
        background: var(--accent-blue);
        flex-shrink: 0;
        animation: pulse 1.6s infinite;
      }
      @keyframes pulse {
        0% {
          box-shadow: 0 0 0 0 var(--accent-blue-ring);
        }
        70% {
          box-shadow: 0 0 0 8px transparent;
        }
        100% {
          box-shadow: 0 0 0 0 transparent;
        }
      }
      .summary {
        margin: 4px 0 0;
        font-size: 0.82rem;
        line-height: 1.5;
        max-width: 900px;
      }
      .results {
        gap: 14px;
      }
      @media (max-width: 640px) {
        .scan-bar {
          flex-direction: column;
        }
        .summary-hint {
          display: none;
        }
        .options summary {
          padding: 14px 16px;
        }
      }
    `,
  ],
})
export class DiscoverPage {
  readonly ws = inject(WorkspaceStore);
  readonly optionsOpen = typeof window !== 'undefined' && window.innerWidth > 900;

  optionsSummary(): string {
    const engine = this.ws.searchEngineOptions.find((o) => o.id === this.ws.selectedSearchEngine())?.label ?? '';
    const depth = this.ws.selectedDepth() === 'deep' ? 'Deep' : 'Fast';
    const provider = this.ws.providerOptions.find((o) => o.id === this.ws.selectedProvider())?.label ?? '';
    return `${engine} · ${depth} · ${provider}`;
  }
}
