import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../components/icon/icon.component';
import { IdeaSkeletonComponent } from '../components/idea-skeleton/idea-skeleton.component';
import { LayoutToggleComponent } from '../components/layout-toggle/layout-toggle.component';
import { TavilyCardComponent } from '../components/tavily-card/tavily-card.component';
import { WorkspaceStore } from '../services/workspace.store';

@Component({
  selector: 'app-signals-page',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    IconComponent,
    IdeaSkeletonComponent,
    LayoutToggleComponent,
    TavilyCardComponent,
  ],
  template: `
    <div class="page">
      <section class="card">
        <div class="toolbar">
          <div class="input-icon">
            <app-icon name="search" [size]="18" />
            <input
              type="search"
              class="input"
              [ngModel]="ws.threadSearch()"
              (ngModelChange)="ws.onThreadSearchChange($event)"
              placeholder="Search threads, reviews and queries"
              aria-label="Search signals"
            />
          </div>
          <span class="muted count">{{ ws.tavilyResults().length }} threads</span>
          <app-layout-toggle />
        </div>
      </section>

      @if (ws.isScanning() && ws.tavilyResults().length === 0) {
        <div class="ideas-grid">
          @for (slot of [1, 2, 3]; track slot) {
            <app-idea-skeleton />
          }
        </div>
      } @else if (ws.tavilyResults().length === 0) {
        <div class="card empty">
          <span class="empty-icon"><app-icon name="signals" /></span>
          <h3>No signals captured yet</h3>
          <p>
            Every scan stores the raw Reddit, Hacker News, GitHub, App Store and WordPress threads it read. They show up
            here.
          </p>
          <a class="btn btn-primary" routerLink="/discover">Run a scan</a>
        </div>
      } @else if (ws.effectiveLayout() === 'table') {
        <div class="table-card-wrapper">
          <table class="oneui-table">
            <thead>
              <tr>
                <th>Niche &amp; Source</th>
                <th>Thread &amp; Snippet</th>
                <th>Query</th>
                <th>Date</th>
                <th class="col-actions">Action</th>
              </tr>
            </thead>
            <tbody>
              @for (result of ws.tavilyResults(); track result._id) {
                <tr [class.is-busy]="ws.isIdeaBusy(result._id)">
                  <td>
                    <div class="table-stack">
                      <span class="table-niche">{{ result.niche }}</span>
                      <a class="table-source-link" [href]="result.url" target="_blank" rel="noopener noreferrer">
                        {{ ws.formatSourceLabel(result.url) }} &nearr;
                      </a>
                      <span class="table-engine-tag">
                        {{ result.sourceEngine === 'free' ? 'Free Web' : 'Tavily' }}
                      </span>
                    </div>
                  </td>
                  <td class="col-wide">
                    <a class="table-title-link" [href]="result.url" target="_blank" rel="noopener noreferrer">
                      {{ result.title }}
                    </a>
                    <p class="table-subtext">{{ result.content }}</p>
                  </td>
                  <td>
                    <code class="table-query">{{ result.query }}</code>
                  </td>
                  <td class="col-nowrap">{{ result.createdAt | date: 'MMM d, y' }}</td>
                  <td class="col-actions">
                    <button
                      type="button"
                      class="table-icon-btn delete"
                      [disabled]="ws.isIdeaBusy(result._id)"
                      (click)="ws.deleteTavilyResult(result._id)"
                      aria-label="Delete search result"
                      title="Delete"
                    >
                      &times;
                    </button>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      } @else {
        <div [ngClass]="ws.effectiveLayout() === 'list' ? 'ideas-list' : 'ideas-grid'">
          @for (result of ws.tavilyResults(); track result._id) {
            <app-tavily-card
              [result]="result"
              [layout]="ws.effectiveLayout() === 'list' ? 'list' : 'grid'"
              [isBusy]="ws.isIdeaBusy(result._id)"
              (deleteClick)="ws.deleteTavilyResult($event)"
            />
          }
        </div>
      }
    </div>
  `,
  styles: [
    `
      .count {
        font-size: 0.82rem;
        margin-left: auto;
      }
      @media (max-width: 640px) {
        .count {
          margin-left: 0;
        }
      }
    `,
  ],
})
export class SignalsPage implements OnInit {
  readonly ws = inject(WorkspaceStore);

  ngOnInit(): void {
    this.ws.loadTavilyResults();
  }
}
