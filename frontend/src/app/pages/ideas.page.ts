import { CommonModule } from '@angular/common';
import { Component, Input, OnChanges, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../components/icon/icon.component';
import { IdeaCollectionComponent } from '../components/idea-collection/idea-collection.component';
import { LayoutToggleComponent } from '../components/layout-toggle/layout-toggle.component';
import { VaultSortChoice } from '../models/idea.model';
import { IdeaScope, WorkspaceStore } from '../services/workspace.store';

@Component({
  selector: 'app-ideas-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, IconComponent, IdeaCollectionComponent, LayoutToggleComponent],
  template: `
    <div class="page">
      <section class="card">
        <div class="toolbar">
          <div class="input-icon">
            <app-icon name="search" [size]="18" />
            <input
              type="search"
              class="input"
              [ngModel]="ws.vaultSearch()"
              (ngModelChange)="ws.onVaultSearchChange($event)"
              placeholder="Search by keyword, industry, customer or tool"
              aria-label="Search ideas"
            />
          </div>
          <div class="segmented" role="group" aria-label="Sort">
            @for (s of sorts; track s.id) {
              <button
                type="button"
                [class.active]="ws.vaultSort() === s.id"
                (click)="ws.setVaultSort(s.id)"
                [title]="
                  s.id === 'forYou' && !ws.preferences()?.active
                    ? 'Star or delete a few more ideas to unlock personal ranking'
                    : ''
                "
              >
                @if (s.id === 'forYou') {
                  <app-icon name="sparkles" [size]="14" />
                }
                {{ s.label }}
              </button>
            }
          </div>
        </div>
        <div class="toolbar toolbar-2">
          @if (scope === 'all') {
            <div class="segmented" role="group" aria-label="Market size">
              <button type="button" [class.active]="ws.vaultBroadOnly()" (click)="ws.setBroadOnly(true)">
                Broad market
              </button>
              <button type="button" [class.active]="!ws.vaultBroadOnly()" (click)="ws.setBroadOnly(false)">
                All ideas
              </button>
            </div>
          }
          <button
            type="button"
            class="btn btn-ghost btn-sm"
            [attr.aria-expanded]="showFilters()"
            (click)="showFilters.set(!showFilters())"
          >
            <app-icon name="filter" [size]="15" /> {{ showFilters() ? 'Hide filters' : 'More filters' }}
          </button>
          @if (ws.hasActiveVaultFilters()) {
            <button type="button" class="btn btn-ghost btn-sm" (click)="ws.clearVaultFilters()">Reset</button>
          }
          <span class="toolbar-spacer"></span>
          <app-layout-toggle />
        </div>
        @if (showFilters()) {
          <div class="toolbar toolbar-2">
            <span class="field-label">Willingness to pay</span>
            <div class="segmented" role="group" aria-label="Minimum willingness to pay">
              @for (opt of ws.scoreFilterOptions; track opt.value) {
                <button
                  type="button"
                  [class.active]="ws.vaultMinScore() === opt.value"
                  (click)="ws.setMinScore(opt.value)"
                >
                  {{ opt.label }}
                </button>
              }
            </div>
            <div class="chip-row" role="group" aria-label="Signal quality filters">
              <button
                type="button"
                class="chip clickable"
                [class.accent]="ws.vaultVerifiedOnly()"
                [attr.aria-pressed]="ws.vaultVerifiedOnly()"
                (click)="ws.toggleVerifiedOnly()"
              >
                Verified only
              </button>
              <button
                type="button"
                class="chip clickable"
                [class.accent]="ws.vaultHasPaymentProof()"
                [attr.aria-pressed]="ws.vaultHasPaymentProof()"
                (click)="ws.toggleHasPaymentProof()"
              >
                Payment proof
              </button>
              <button
                type="button"
                class="chip clickable"
                [class.accent]="ws.vaultMinSources() >= 2"
                [attr.aria-pressed]="ws.vaultMinSources() >= 2"
                (click)="ws.toggleMultiSourceOnly()"
              >
                2+ sources
              </button>
            </div>
            @if (scope === 'all') {
              <span class="toolbar-spacer"></span>
              <button
                type="button"
                class="btn btn-ghost btn-sm"
                (click)="ws.purgeLowScore()"
                title="Delete unstarred ideas with a willingness to pay of 6 or lower"
              >
                <app-icon name="trash" [size]="15" /> Delete low scores
              </button>
              <button
                type="button"
                class="btn btn-ghost btn-sm"
                (click)="ws.clearUnstarred()"
                title="Delete all unstarred ideas"
              >
                <app-icon name="trash" [size]="15" /> Delete unstarred
              </button>
            }
          </div>
        }
      </section>

      <div class="section-head">
        <span class="muted">
          {{ ws.totalIdeasCount() | number }} {{ ws.totalIdeasCount() === 1 ? 'idea' : 'ideas' }}
          @if (ws.hasActiveVaultFilters()) {
            · filtered
          }
        </span>
      </div>

      @if (!ws.isLoadingList() && ws.ideas().length === 0) {
        <div class="card empty">
          <span class="empty-icon"><app-icon [name]="scope === 'starred' ? 'star' : 'bulb'" /></span>
          @if (ws.hasActiveVaultFilters()) {
            <h3>No ideas match these filters</h3>
            <p>Reset the quality filters or broaden your search.</p>
          } @else if (scope === 'all' && ws.vaultBroadOnly() && ws.allIdeasCount() > 0) {
            <h3>No broad-market ideas yet</h3>
            <p>
              Your {{ ws.allIdeasCount() | number }} saved ideas are older or not fact-checked. This view only shows
              ideas an AI check confirmed and that large groups already pay to solve.
            </p>
            <button type="button" class="btn btn-outline" (click)="ws.setBroadOnly(false)">Show all ideas</button>
          } @else if (scope === 'starred') {
            <h3>Your shortlist is empty</h3>
            <p>Star the ideas worth validating. Stars also teach the radar what you like.</p>
            <a class="btn btn-outline" routerLink="/ideas">Browse all ideas</a>
          } @else {
            <h3>No ideas yet</h3>
            <p>Scan a common problem or switch on Auto-Radar to start filling the vault.</p>
            <a class="btn btn-primary" routerLink="/discover">Start discovering</a>
          }
        </div>
      } @else {
        <app-idea-collection
          [ideas]="ws.ideas()"
          [layout]="ws.effectiveLayout()"
          [loading]="ws.isLoadingList()"
          [skeletonCount]="6"
        />
      }

      @if (ws.hasMoreIdeas()) {
        <div class="load-more">
          <button type="button" class="btn btn-outline" [disabled]="ws.isLoadingMore()" (click)="ws.loadMoreIdeas()">
            {{ ws.isLoadingMore() ? 'Loading…' : 'Load more' }}
          </button>
        </div>
      }
    </div>
  `,
  styles: [
    `
      .toolbar-2 {
        border-top: 1px solid var(--border-subtle);
      }
      .load-more {
        display: flex;
        justify-content: center;
      }
    `,
  ],
})
export class IdeasPage implements OnChanges {
  readonly ws = inject(WorkspaceStore);
  readonly showFilters = signal(false);

  /** Bound from route data. */
  @Input() scope: IdeaScope = 'all';

  readonly sorts: { id: VaultSortChoice; label: string }[] = [
    { id: 'score', label: 'Top score' },
    { id: 'newest', label: 'Newest' },
    { id: 'forYou', label: 'For you' },
  ];

  ngOnChanges(): void {
    this.ws.enterIdeaScope(this.scope);
  }
}
