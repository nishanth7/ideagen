import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { IconComponent } from '../components/icon/icon.component';
import { IdeaSkeletonComponent } from '../components/idea-skeleton/idea-skeleton.component';
import { LayoutToggleComponent } from '../components/layout-toggle/layout-toggle.component';
import { OneLinerIdea } from '../models/idea.model';
import { WorkspaceStore } from '../services/workspace.store';

@Component({
  selector: 'app-one-liners-page',
  standalone: true,
  imports: [CommonModule, FormsModule, IconComponent, IdeaSkeletonComponent, LayoutToggleComponent],
  template: `
    <div class="page">
      <section class="card">
        <div class="card-header">
          <div>
            <h2>Distil one-liners with AI</h2>
            <p>Turns vault ideas into crisp, scannable single-line pitches.</p>
          </div>
        </div>
        <form class="card-content generator" (ngSubmit)="ws.generateOneLiners()">
          <label class="field grow">
            <span class="field-label">Research angle (optional)</span>
            <input
              class="input"
              name="oneLinerFocus"
              [ngModel]="ws.oneLinerFocus()"
              (ngModelChange)="ws.oneLinerFocus.set($event)"
              placeholder="e.g. B2B under $50/mo, Healthcare, Quick MVPs"
              [disabled]="ws.isGeneratingOneLiners()"
            />
          </label>
          <div class="field">
            <span class="field-label">Source ideas</span>
            <div class="segmented">
              <button
                type="button"
                [class.active]="!ws.oneLinerStarredOnly()"
                [disabled]="ws.isGeneratingOneLiners()"
                (click)="ws.oneLinerStarredOnly.set(false)"
              >
                All ideas
              </button>
              <button
                type="button"
                [class.active]="ws.oneLinerStarredOnly()"
                [disabled]="ws.isGeneratingOneLiners()"
                (click)="ws.oneLinerStarredOnly.set(true)"
              >
                Starred only
              </button>
            </div>
          </div>
          <button type="submit" class="btn btn-primary generate-btn" [disabled]="ws.isGeneratingOneLiners()">
            <app-icon name="sparkles" [size]="16" />
            {{ ws.isGeneratingOneLiners() ? 'Generating…' : 'Generate' }}
          </button>
        </form>
      </section>

      <section class="card">
        <div class="toolbar">
          <div class="input-icon">
            <app-icon name="search" [size]="18" />
            <input
              type="search"
              class="input"
              [ngModel]="ws.oneLinerSearch()"
              (ngModelChange)="ws.onOneLinerSearchChange($event)"
              placeholder="Search one-liners"
              aria-label="Search one-liners"
            />
          </div>
          <span class="muted count">{{ ws.oneLiners().length }} one-liners</span>
          <app-layout-toggle />
        </div>
      </section>

      @if (ws.isGeneratingOneLiners() && ws.oneLiners().length === 0) {
        <div class="ideas-grid">
          @for (slot of [1, 2, 3]; track slot) {
            <app-idea-skeleton />
          }
        </div>
      } @else if (ws.oneLiners().length === 0) {
        <div class="card empty">
          <span class="empty-icon"><app-icon name="lines" /></span>
          <h3>No one-liners yet</h3>
          <p>Click <strong>Generate</strong> to distil your vault ideas into single-line Micro-SaaS pitches.</p>
        </div>
      } @else if (ws.effectiveLayout() === 'table') {
        <div class="table-card-wrapper">
          <table class="oneui-table">
            <thead>
              <tr>
                <th>Score</th>
                <th>Single-Line Pitch &amp; Why Now</th>
                <th>Buyer &amp; Niche</th>
                <th>Pricing</th>
                <th>Merged</th>
                <th class="col-actions">Actions</th>
              </tr>
            </thead>
            <tbody>
              @for (item of ws.oneLiners(); track item._id) {
                <tr [class.is-busy]="ws.isIdeaBusy(item._id)">
                  <td class="col-nowrap">
                    <span
                      class="table-score-pill"
                      [ngClass]="
                        item.viabilityScore >= 8 ? 'score-high' : item.viabilityScore >= 5 ? 'score-mid' : 'score-low'
                      "
                    >
                      {{ item.viabilityScore }}/10
                    </span>
                  </td>
                  <td class="col-wide">
                    <strong class="table-headline">{{ item.oneLiner }}</strong>
                    @if (item.whyNow) {
                      <p class="table-subtext">{{ item.whyNow }}</p>
                    }
                  </td>
                  <td>
                    <div class="table-stack">
                      <span class="table-niche">{{ item.targetBuyer }}</span>
                      @if (item.niche) {
                        <span class="table-industry">{{ item.niche }}</span>
                      }
                    </div>
                  </td>
                  <td>{{ item.monetizationHook }}</td>
                  <td class="col-nowrap">{{ item.sourceIdeaCount }} ideas</td>
                  <td class="col-actions">
                    <div class="table-actions">
                      <button
                        type="button"
                        class="table-detail-btn"
                        [disabled]="ws.isScanning() || ws.isIdeaBusy(item._id)"
                        (click)="researchOneLiner(item)"
                        title="Run live Scan Market on this niche"
                      >
                        Research
                      </button>
                      <button
                        type="button"
                        class="table-icon-btn star"
                        [class.active]="item.isBookmarked"
                        [disabled]="ws.isIdeaBusy(item._id)"
                        (click)="ws.toggleOneLinerBookmark(item._id)"
                        aria-label="Star single-line idea"
                      >
                        &#9733;
                      </button>
                      <button
                        type="button"
                        class="table-icon-btn delete"
                        [disabled]="ws.isIdeaBusy(item._id)"
                        (click)="ws.deleteOneLiner(item._id)"
                        aria-label="Delete single-line idea"
                      >
                        &times;
                      </button>
                    </div>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      } @else {
        <div [ngClass]="ws.effectiveLayout() === 'list' ? 'ideas-list' : 'ideas-grid'">
          @for (item of ws.oneLiners(); track item._id) {
            <article class="oneliner-card" [class.is-busy]="ws.isIdeaBusy(item._id)">
              <div class="oneliner-top">
                <div class="oneliner-badges">
                  <span
                    class="table-score-pill"
                    [ngClass]="
                      item.viabilityScore >= 8 ? 'score-high' : item.viabilityScore >= 5 ? 'score-mid' : 'score-low'
                    "
                  >
                    {{ item.viabilityScore }}/10
                  </span>
                  @if (item.industry) {
                    <span class="niche-chip-static">{{ item.industry }}</span>
                  }
                  @if (item.niche) {
                    <span class="niche-chip-static accent">{{ item.niche }}</span>
                  }
                  <span class="niche-chip-static">{{ item.sourceIdeaCount }} source ideas</span>
                </div>
              </div>

              <p class="oneliner-pitch">{{ item.oneLiner }}</p>

              @if (item.whyNow) {
                <p class="oneliner-why">{{ item.whyNow }}</p>
              }

              <div class="oneliner-footer">
                <div class="oneliner-meta">
                  <span><strong>Buyer:</strong> {{ item.targetBuyer || 'SMB' }}</span>
                  <span>&middot;</span>
                  <span><strong>Pricing:</strong> {{ item.monetizationHook }}</span>
                </div>

                <div class="oneliner-actions">
                  <button
                    type="button"
                    class="research-niche-btn"
                    [disabled]="ws.isScanning() || ws.isIdeaBusy(item._id)"
                    (click)="researchOneLiner(item)"
                  >
                    Research Deeper
                  </button>
                  <button
                    type="button"
                    class="table-icon-btn star"
                    [class.active]="item.isBookmarked"
                    [disabled]="ws.isIdeaBusy(item._id)"
                    (click)="ws.toggleOneLinerBookmark(item._id)"
                    aria-label="Star single-line idea"
                    title="Star / Unstar"
                  >
                    &#9733;
                  </button>
                  <button
                    type="button"
                    class="table-icon-btn delete"
                    [disabled]="ws.isIdeaBusy(item._id)"
                    (click)="ws.deleteOneLiner(item._id)"
                    aria-label="Delete single-line idea"
                    title="Delete"
                  >
                    &times;
                  </button>
                </div>
              </div>
            </article>
          }
        </div>
      }
    </div>
  `,
  styles: [
    `
      .generator {
        display: flex;
        align-items: flex-end;
        flex-wrap: wrap;
        gap: 14px;
      }
      .grow {
        flex: 1;
        min-width: 240px;
      }
      .count {
        font-size: 0.82rem;
        margin-left: auto;
      }
      @media (max-width: 640px) {
        .generator {
          flex-direction: column;
          align-items: stretch;
        }
        .grow {
          min-width: 0;
        }
        .count {
          margin-left: 0;
        }
      }
    `,
  ],
})
export class OneLinersPage implements OnInit {
  readonly ws = inject(WorkspaceStore);
  private readonly router = inject(Router);

  ngOnInit(): void {
    this.ws.loadOneLiners();
  }

  /** Run a full scan on the one-liner's niche and jump to Discover. */
  researchOneLiner(item: OneLinerIdea): void {
    const query = (item.niche || item.targetBuyer || item.oneLiner).trim();
    if (!query || this.ws.isScanning()) return;
    this.ws.startScan(query);
    this.router.navigate(['/discover']);
  }
}
