import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../components/icon/icon.component';
import { StatusBadgeComponent } from '../components/factory/status-badge.component';
import {
  absoluteTime,
  apiErrorMessage,
  formatCount,
  relativeTime,
  statusLabel,
} from '../components/factory/factory-format';
import { FactoryLead, FactoryProject, LEAD_STATUSES, LeadStatus } from '../models/factory.model';
import { FactoryService } from '../services/factory.service';

const PAGE_SIZE = 50;

/**
 * Leads are personal data: shown to the founder only, never logged, no export.
 */
@Component({
  selector: 'app-factory-leads-page',
  standalone: true,
  imports: [RouterLink, IconComponent, StatusBadgeComponent],
  template: `
    <div class="page">
      <section class="card">
        <div class="toolbar lead-filters">
          <label class="field">
            <span class="field-label">Project</span>
            <select class="input" [value]="projectId()" (change)="setProject($event)">
              <option value="">All projects</option>
              @for (p of projects(); track p._id) {
                <option [value]="p._id">{{ p.name }}</option>
              }
            </select>
          </label>
          <label class="field">
            <span class="field-label">Status</span>
            <select class="input" [value]="status()" (change)="setStatus($event)">
              <option value="">Any status</option>
              @for (s of statuses; track s) {
                <option [value]="s">{{ label(s) }}</option>
              }
            </select>
          </label>
          <div class="internal-toggle">
            <button
              type="button"
              role="switch"
              class="switch"
              id="leads-internal"
              [class.on]="internal()"
              [attr.aria-checked]="internal()"
              (click)="toggleInternal()"
              aria-label="Include internal traffic"
            ></button>
            <span class="field-label" aria-hidden="true">Include internal traffic</span>
          </div>
          <span class="toolbar-spacer"></span>
          <button type="button" class="btn btn-ghost btn-sm" [disabled]="loading()" (click)="load()">
            <app-icon name="refresh" [size]="16" /> Refresh
          </button>
        </div>
      </section>

      @if (projectsError()) {
        <div class="fx-alert warn" role="alert">
          <app-icon name="alert" [size]="18" />
          <div class="fx-alert-body">{{ projectsError() }}</div>
          <button type="button" class="btn btn-outline btn-sm" (click)="loadProjects()">Retry</button>
        </div>
      }

      @if (loading() && leads().length === 0) {
        <div class="card fx-skeleton-stack" aria-hidden="true">
          @for (slot of [1, 2, 3, 4, 5]; track slot) {
            <span class="fx-skeleton tall"></span>
          }
        </div>
        <span class="sr-only" role="status">Loading leads…</span>
      } @else if (error()) {
        <div class="card card-content">
          <div class="fx-alert danger" role="alert">
            <app-icon name="alert" [size]="18" />
            <div class="fx-alert-body">{{ error() }}</div>
            <button type="button" class="btn btn-outline btn-sm" (click)="load()">Retry</button>
          </div>
        </div>
      } @else if (leads().length === 0) {
        <div class="card empty">
          <span class="empty-icon"><app-icon name="users" /></span>
          @if (filtered()) {
            <h3>No leads match these filters</h3>
            <p>Try another project or status, or include internal traffic.</p>
            <button type="button" class="btn btn-outline" (click)="clearFilters()">Clear filters</button>
          } @else {
            <h3>No leads yet</h3>
            <p>Signups appear here once a project is live and visitors join the waitlist.</p>
            <a class="btn btn-outline" routerLink="/factory">Go to projects</a>
          }
        </div>
      } @else {
        <div class="table-card-wrapper leads-table" [class.is-loading]="loading()">
          <table class="oneui-table">
            <caption class="sr-only">
              Leads, page
              {{
                page()
              }}
              of
              {{
                pages()
              }}
            </caption>
            <thead>
              <tr>
                <th scope="col">Email</th>
                <th scope="col">Project</th>
                <th scope="col">Status</th>
                <th scope="col">Confirmed</th>
                <th scope="col">Source</th>
                <th scope="col">Country</th>
                <th scope="col">Created</th>
              </tr>
            </thead>
            <tbody>
              @for (lead of leads(); track lead._id) {
                <tr>
                  <td class="lead-email">
                    {{ lead.email }}
                    @if (lead.isInternal) {
                      <span class="badge">Internal</span>
                    }
                  </td>
                  <td>{{ lead.project?.name || '—' }}</td>
                  <td><app-status-badge [status]="lead.status" /></td>
                  <td class="col-nowrap" [title]="abs(lead.doubleOptInAt)">{{ date(lead.doubleOptInAt) }}</td>
                  <td>{{ source(lead) }}</td>
                  <td>{{ lead.country || '—' }}</td>
                  <td class="col-nowrap" [title]="abs(lead.createdAt)">{{ ago(lead.createdAt) }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        <ul class="card list leads-cards" [class.is-loading]="loading()" aria-label="Leads">
          @for (lead of leads(); track lead._id) {
            <li class="list-item lead-card">
              <div class="list-main">
                <strong>{{ lead.email }}</strong>
                <span>{{ lead.project?.name || '—' }} · {{ source(lead) }} · {{ lead.country || '—' }}</span>
                <span [title]="abs(lead.createdAt)">
                  Joined {{ ago(lead.createdAt) }}
                  @if (lead.doubleOptInAt) {
                    · confirmed {{ date(lead.doubleOptInAt) }}
                  }
                </span>
              </div>
              <div class="lead-badges">
                <app-status-badge [status]="lead.status" />
                @if (lead.isInternal) {
                  <span class="badge">Internal</span>
                }
              </div>
            </li>
          }
        </ul>

        <nav class="pager" aria-label="Leads pages">
          <span class="muted" aria-live="polite">
            {{ count(rangeStart()) }}–{{ count(rangeEnd()) }} of {{ count(total()) }}
          </span>
          <div class="pager-btns">
            <button
              type="button"
              class="btn btn-outline btn-sm"
              [disabled]="page() <= 1 || loading()"
              (click)="goTo(page() - 1)"
            >
              Previous
            </button>
            <span class="muted">Page {{ page() }} of {{ pages() }}</span>
            <button
              type="button"
              class="btn btn-outline btn-sm"
              [disabled]="page() >= pages() || loading()"
              (click)="goTo(page() + 1)"
            >
              Next
            </button>
          </div>
        </nav>
      }
    </div>
  `,
  styles: [
    `
      .lead-filters {
        align-items: flex-end;
        gap: var(--space-3);
      }
      .lead-filters .field {
        min-width: 180px;
      }
      .internal-toggle {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        min-height: 40px;
      }
      .lead-email {
        overflow-wrap: anywhere;
        font-weight: 600;
      }
      .lead-email .badge {
        margin-left: var(--space-1);
      }
      .lead-badges {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: var(--space-1);
      }
      .leads-cards {
        display: none;
        margin: 0;
        padding: 0;
        list-style: none;
      }
      .lead-card .list-main strong {
        white-space: normal;
        overflow-wrap: anywhere;
      }
      .is-loading {
        opacity: 0.6;
      }
      .pager {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: var(--space-3);
        font-size: 0.84rem;
      }
      .pager-btns {
        display: flex;
        align-items: center;
        gap: var(--space-3);
      }
      @media (max-width: 640px) {
        .lead-filters .field {
          min-width: 0;
          flex: 1 1 100%;
        }
        .leads-table {
          display: none;
        }
        .leads-cards {
          display: flex;
        }
      }
    `,
  ],
})
export class FactoryLeadsPage implements OnInit {
  private readonly api = inject(FactoryService);

  readonly statuses = LEAD_STATUSES;
  readonly label = statusLabel;
  readonly count = formatCount;
  readonly ago = (iso: string | null) => relativeTime(iso);
  readonly abs = absoluteTime;

  readonly projects = signal<FactoryProject[]>([]);
  readonly projectsError = signal<string | null>(null);

  readonly projectId = signal('');
  readonly status = signal<LeadStatus | ''>('');
  readonly internal = signal(false);
  readonly page = signal(1);

  readonly leads = signal<FactoryLead[]>([]);
  readonly total = signal(0);
  readonly limit = signal(PAGE_SIZE);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  readonly pages = computed(() => Math.max(1, Math.ceil(this.total() / Math.max(1, this.limit()))));
  readonly rangeStart = computed(() => (this.total() === 0 ? 0 : (this.page() - 1) * this.limit() + 1));
  readonly rangeEnd = computed(() => Math.min(this.total(), (this.page() - 1) * this.limit() + this.leads().length));
  readonly filtered = computed(() => !!this.projectId() || !!this.status() || this.internal());

  private loadSeq = 0;

  ngOnInit(): void {
    this.loadProjects();
    this.load();
  }

  loadProjects(): void {
    this.projectsError.set(null);
    this.api.getProjects().subscribe({
      next: (res) => this.projects.set(res.projects ?? []),
      error: (err) => this.projectsError.set(apiErrorMessage(err, 'Could not load the project filter.')),
    });
  }

  load(): void {
    const seq = ++this.loadSeq;
    this.loading.set(true);
    this.error.set(null);
    this.api
      .getLeads({
        projectId: this.projectId() || undefined,
        status: this.status() || undefined,
        internal: this.internal(),
        page: this.page(),
        limit: PAGE_SIZE,
      })
      .subscribe({
        next: (res) => {
          if (seq !== this.loadSeq) return;
          this.leads.set(res.leads ?? []);
          this.total.set(res.total ?? 0);
          this.limit.set(res.limit || PAGE_SIZE);
          this.page.set(res.page || this.page());
          this.loading.set(false);
        },
        error: (err) => {
          if (seq !== this.loadSeq) return;
          this.error.set(apiErrorMessage(err, 'Could not load leads.'));
          this.loading.set(false);
        },
      });
  }

  setProject(event: Event): void {
    this.projectId.set((event.target as HTMLSelectElement).value);
    this.page.set(1);
    this.load();
  }

  setStatus(event: Event): void {
    this.status.set((event.target as HTMLSelectElement).value as LeadStatus | '');
    this.page.set(1);
    this.load();
  }

  toggleInternal(): void {
    this.internal.update((v) => !v);
    this.page.set(1);
    this.load();
  }

  clearFilters(): void {
    this.projectId.set('');
    this.status.set('');
    this.internal.set(false);
    this.page.set(1);
    this.load();
  }

  goTo(page: number): void {
    if (page < 1 || page > this.pages()) return;
    this.page.set(page);
    this.load();
  }

  source(lead: FactoryLead): string {
    const a = lead.attribution || {};
    const parts = [a.source, a.medium, a.campaign].filter((p): p is string => !!p);
    if (parts.length) return parts.join(' / ');
    return lead.referrerHost || 'Direct';
  }

  date(iso: string | null): string {
    if (!iso) return '—';
    const d = new Date(iso);
    return Number.isFinite(d.getTime())
      ? d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
      : '—';
  }
}
