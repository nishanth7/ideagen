import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../components/icon/icon.component';
import { ConfirmDialogComponent } from '../components/factory/confirm-dialog.component';
import { ProjectFormComponent } from '../components/factory/project-form.component';
import { StatusBadgeComponent } from '../components/factory/status-badge.component';
import {
  MIN_VISITORS_FOR_SIGNAL,
  absoluteTime,
  apiErrorMessage,
  formatCount,
  formatPercent,
  relativeTime,
  statusLabel,
} from '../components/factory/factory-format';
import {
  CreateProjectRequest,
  FactoryOverview,
  FactoryProject,
  FactoryStatus,
  PROJECT_STATUSES,
  ProjectStatus,
  StarredIdea,
} from '../models/factory.model';
import { FactoryService } from '../services/factory.service';
import { WorkspaceStore } from '../services/workspace.store';

type DialogKind = 'publish' | 'pause' | 'kill' | 'delete';
type ProjectAction = DialogKind | 'edit' | 'copy';

const GROUP_HINTS: Record<ProjectStatus, string> = {
  draft: 'Being written. Request publish when the page is ready.',
  pending_publish: 'Waiting for your decision in the Approvals inbox.',
  live: 'Public and collecting signups. Search engines stay blocked (noindex).',
  paused: 'Offline. Edit, then request publish again.',
  killed: 'Stopped for good. Kept for the record.',
};

const TYPE_LABELS: Record<string, string> = {
  standalone: 'Standalone',
  marketplace: 'Marketplace',
  'free-tool-first': 'Free tool first',
};

@Component({
  selector: 'app-factory-projects-page',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    IconComponent,
    StatusBadgeComponent,
    ConfirmDialogComponent,
    ProjectFormComponent,
  ],
  template: `
    <div class="page">
      @if (status(); as s) {
        @if (!s.enabled) {
          <div class="fx-alert warn" role="status">
            <app-icon name="alert" [size]="18" />
            <div class="fx-alert-body">
              <strong>Factory is off until FACTORY_DOMAIN is set on the server</strong>
              <p>You can still create and edit drafts. Nothing can be published until the domain is configured.</p>
            </div>
          </div>
        }
      }

      <section class="kpi-grid" aria-label="Factory numbers" aria-live="polite">
        @if (overviewLoading() && !overview()) {
          @for (slot of [1, 2, 3, 4]; track slot) {
            <div class="card kpi" aria-hidden="true">
              <span class="fx-skeleton"></span>
              <span class="fx-skeleton tall"></span>
            </div>
          }
        } @else if (overview()) {
          @let o = overview()!;
          <div class="card kpi">
            <div class="kpi-top">
              <span>Live projects</span><span class="kpi-icon"><app-icon name="factory" [size]="18" /></span>
            </div>
            <span class="kpi-value">{{ count(o.projects.live) }}</span>
            <span class="kpi-sub">{{ count(o.projects.draft) }} drafts · {{ count(o.projects.paused) }} paused</span>
          </div>
          <a class="card kpi" routerLink="/factory/approvals">
            <div class="kpi-top">
              <span>Pending approvals</span><span class="kpi-icon amber"><app-icon name="inbox" [size]="18" /></span>
            </div>
            <span class="kpi-value">{{ count(o.pendingApprovals) }}</span>
            <span class="kpi-sub">{{ o.pendingApprovals ? 'Waiting for your decision' : 'Nothing waiting' }}</span>
          </a>
          <a class="card kpi" routerLink="/factory/leads">
            <div class="kpi-top">
              <span>Leads</span><span class="kpi-icon green"><app-icon name="users" [size]="18" /></span>
            </div>
            <span class="kpi-value">{{ count(o.leadsTotal) }}</span>
            <span class="kpi-sub">All projects, excluding internal</span>
          </a>
          <div class="card kpi">
            <div class="kpi-top">
              <span>Confirmed this week</span><span class="kpi-icon violet"><app-icon name="check" [size]="18" /></span>
            </div>
            <span class="kpi-value">{{ count(o.confirmedThisWeek) }}</span>
            <span class="kpi-sub">Double opt-in completed</span>
          </div>
        } @else if (overviewError()) {
          <div class="fx-alert danger kpi-error" role="alert">
            <app-icon name="alert" [size]="18" />
            <div class="fx-alert-body">{{ overviewError() }}</div>
            <button type="button" class="btn btn-outline btn-sm" (click)="loadOverview()">Retry</button>
          </div>
        }
      </section>

      <div class="fx-alert" role="note">
        <app-icon name="info" [size]="18" />
        <div class="fx-alert-body">
          <span>
            The factory drafts; you decide. <strong>Publishing</strong> and <strong>killing</strong> a project create a
            request in the <a routerLink="/factory/approvals">Approvals inbox</a>, and nothing changes until you approve
            it there.
          </span>
        </div>
      </div>

      <div class="page-grid">
        <div class="stack">
          <div class="section-head">
            <h2>Projects</h2>
            <button
              type="button"
              class="btn btn-ghost btn-sm"
              [disabled]="projectsLoading()"
              (click)="loadProjects()"
              aria-label="Refresh projects"
            >
              <app-icon name="refresh" [size]="16" /> Refresh
            </button>
          </div>

          @if (projectsLoading() && projects().length === 0) {
            @for (slot of [1, 2]; track slot) {
              <div class="card fx-skeleton-stack" aria-hidden="true">
                <span class="fx-skeleton tall"></span>
                <span class="fx-skeleton"></span>
                <span class="fx-skeleton block"></span>
              </div>
            }
            <span class="sr-only" role="status">Loading projects…</span>
          } @else if (projectsError()) {
            <div class="card card-content">
              <div class="fx-alert danger" role="alert">
                <app-icon name="alert" [size]="18" />
                <div class="fx-alert-body">{{ projectsError() }}</div>
                <button type="button" class="btn btn-outline btn-sm" (click)="loadProjects()">Retry</button>
              </div>
            </div>
          } @else if (projects().length === 0) {
            <div class="card empty">
              <span class="empty-icon"><app-icon name="factory" /></span>
              <h3>No projects yet</h3>
              <p>Star an idea in the vault, then create a draft landing page for it with the form.</p>
              <a class="btn btn-outline" routerLink="/starred">Open starred ideas</a>
            </div>
          } @else {
            @for (group of groups(); track group.status) {
              @if (group.projects.length > 0 || group.status !== 'killed') {
                <section class="fx-group" [attr.aria-labelledby]="'grp-' + group.status">
                  <div class="fx-group-head">
                    <h3 [id]="'grp-' + group.status">
                      {{ groupTitle(group.status) }} <span class="muted">{{ group.projects.length }}</span>
                    </h3>
                    <p class="muted">{{ hint(group.status) }}</p>
                  </div>
                  @if (group.projects.length === 0) {
                    <p class="fx-group-empty muted">None</p>
                  } @else {
                    <div class="fx-cards">
                      @for (p of group.projects; track p._id) {
                        <article class="card fx-card" [attr.aria-label]="p.name">
                          <div class="card-header">
                            <div class="fx-card-title">
                              <h4>{{ p.name }}</h4>
                              <div class="chip-row">
                                <app-status-badge [status]="p.status" />
                                <span class="badge">{{ typeLabel(p.type) }}</span>
                              </div>
                            </div>
                          </div>

                          @if (editingId() === p._id) {
                            <div class="card-content">
                              <app-project-form
                                mode="edit"
                                [project]="p"
                                [busy]="isBusy(p._id, 'edit')"
                                [serverError]="editError()"
                                (save)="saveEdit(p, $event)"
                                (cancelled)="cancelEdit()"
                              />
                            </div>
                          } @else {
                            <div class="card-content fx-card-body">
                              <p class="fx-url">
                                @if (p.status === 'live' && p.pageUrl) {
                                  <a [href]="p.pageUrl" target="_blank" rel="noopener noreferrer">
                                    {{ p.pageUrl }} <app-icon name="external" [size]="14" />
                                    <span class="sr-only">(opens in a new tab)</span>
                                  </a>
                                } @else {
                                  <span class="muted">{{ p.pageUrl || p.slug }}</span>
                                }
                              </p>
                              @if (p.page.headline) {
                                <p class="fx-headline">{{ p.page.headline }}</p>
                              }

                              <dl class="fx-funnel">
                                <div>
                                  <dt>Visitors</dt>
                                  <dd>{{ count(p.funnel?.uniqueVisitors) }}</dd>
                                </div>
                                <div>
                                  <dt>Signups</dt>
                                  <dd>{{ count(p.funnel?.signups) }}</dd>
                                </div>
                                <div>
                                  <dt>Confirmed</dt>
                                  <dd>{{ count(p.funnel?.confirmed) }}</dd>
                                </div>
                                <div>
                                  <dt>Signup rate</dt>
                                  <dd>{{ pct(p.funnel?.signupRate) }}</dd>
                                </div>
                              </dl>
                              @if (p.status !== 'draft' && lowData(p)) {
                                <p class="fx-lowdata">
                                  <span class="badge warn">Not enough data</span>
                                  <span class="muted">
                                    {{ plural(p.funnel?.signups ?? 0, 'signup') }} ·
                                    {{ plural(p.funnel?.uniqueVisitors ?? 0, 'visitor') }}. Rates are noisy under
                                    {{ minVisitors }} unique visitors.
                                  </span>
                                </p>
                              }
                              <p class="fx-meta muted">
                                Updated <span [title]="abs(p.updatedAt)">{{ ago(p.updatedAt) }}</span>
                                @if (p.publishedAt) {
                                  · published <span [title]="abs(p.publishedAt)">{{ ago(p.publishedAt) }}</span>
                                }
                              </p>
                            </div>

                            @if (p.status !== 'killed') {
                              <div class="card-actions">
                                @switch (p.status) {
                                  @case ('pending_publish') {
                                    <a class="btn btn-outline btn-sm" routerLink="/factory/approvals"
                                      >Review in Approvals</a
                                    >
                                  }
                                  @case ('live') {
                                    <button
                                      type="button"
                                      class="btn btn-ghost btn-sm"
                                      [disabled]="busyId() === p._id"
                                      (click)="copyInternalLink(p)"
                                    >
                                      <app-icon [name]="copiedId() === p._id ? 'check' : 'copy'" [size]="16" />
                                      {{
                                        isBusy(p._id, 'copy')
                                          ? 'Copying…'
                                          : copiedId() === p._id
                                            ? 'Copied'
                                            : 'Copy internal-traffic link'
                                      }}
                                    </button>
                                    <button
                                      type="button"
                                      class="btn btn-outline btn-sm"
                                      [disabled]="busyId() === p._id"
                                      (click)="openDialog('pause', p)"
                                    >
                                      <app-icon name="pause" [size]="16" /> Pause
                                    </button>
                                    <button
                                      type="button"
                                      class="btn btn-danger-soft btn-sm"
                                      [disabled]="busyId() === p._id"
                                      (click)="openDialog('kill', p)"
                                    >
                                      Request kill
                                    </button>
                                  }
                                  @default {
                                    @if (p.status === 'draft') {
                                      <button
                                        type="button"
                                        class="btn btn-ghost btn-sm"
                                        [disabled]="busyId() === p._id"
                                        (click)="openDialog('delete', p)"
                                      >
                                        <app-icon name="trash" [size]="16" /> Delete
                                      </button>
                                    }
                                    <button
                                      type="button"
                                      class="btn btn-outline btn-sm"
                                      [disabled]="busyId() === p._id"
                                      (click)="startEdit(p)"
                                    >
                                      <app-icon name="edit" [size]="16" /> Edit
                                    </button>
                                    <button
                                      type="button"
                                      class="btn btn-primary btn-sm"
                                      [disabled]="busyId() === p._id"
                                      (click)="openDialog('publish', p)"
                                    >
                                      <app-icon name="send" [size]="16" /> Request publish
                                    </button>
                                  }
                                }
                              </div>
                            }
                          }
                        </article>
                      }
                    </div>
                  }
                </section>
              }
            }
          }
        </div>

        <div class="stack">
          <section class="card" aria-labelledby="new-project-title">
            <div class="card-header">
              <div>
                <h2 id="new-project-title">New project</h2>
                <p>Creates a draft. Nothing is public until you approve a publish request.</p>
              </div>
            </div>
            <div class="card-content">
              @if (ideasError()) {
                <div class="fx-alert danger ideas-error" role="alert">
                  <app-icon name="alert" [size]="18" />
                  <div class="fx-alert-body">{{ ideasError() }}</div>
                  <button type="button" class="btn btn-outline btn-sm" (click)="loadIdeas()">Retry</button>
                </div>
              }
              <app-project-form
                #createForm
                mode="create"
                [ideas]="ideas()"
                [ideasLoading]="ideasLoading()"
                [domain]="status()?.domain || ''"
                [busy]="creating()"
                [serverError]="createError()"
                (save)="create($event)"
              />
            </div>
          </section>
        </div>
      </div>
    </div>

    @if (dialog(); as d) {
      <app-confirm-dialog
        [title]="dialogCopy().title"
        [message]="dialogCopy().message"
        [confirmLabel]="dialogCopy().confirm"
        [busyLabel]="dialogCopy().busy"
        [tone]="d.kind === 'delete' || d.kind === 'kill' ? 'danger' : 'primary'"
        [reasonLabel]="d.kind === 'kill' ? 'Reason (optional)' : null"
        reasonPlaceholder="e.g. 2.1% signup rate after 600 visitors"
        [busy]="busyId() === d.project._id"
        (confirmed)="runDialog($event)"
        (cancelled)="dialog.set(null)"
      />
    }
  `,
  styles: [
    `
      .kpi-error {
        grid-column: 1 / -1;
        align-items: center;
      }
      .ideas-error {
        align-items: center;
        margin-bottom: var(--space-4);
      }
      .fx-group {
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
      }
      .fx-group-head h3 {
        margin: 0;
        font-size: 0.92rem;
        font-weight: 700;
      }
      .fx-group-head p,
      .fx-group-empty {
        margin: 2px 0 0;
        font-size: 0.8rem;
      }
      .fx-cards {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(min(320px, 100%), 1fr));
        gap: var(--space-4);
      }
      .fx-card {
        display: flex;
        flex-direction: column;
      }
      .fx-card-title {
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
        min-width: 0;
      }
      .fx-card-title h4 {
        margin: 0;
        font-size: 0.98rem;
        overflow-wrap: anywhere;
      }
      .fx-card-body {
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
        flex: 1;
      }
      .fx-url {
        margin: 0;
        font-size: 0.8rem;
        overflow-wrap: anywhere;
      }
      .fx-url a {
        display: inline-flex;
        align-items: center;
        gap: var(--space-1);
        color: var(--accent-blue);
        text-decoration: none;
      }
      .fx-url a:hover {
        text-decoration: underline;
      }
      .fx-headline {
        margin: 0;
        font-size: 0.86rem;
        font-weight: 600;
      }
      .fx-funnel {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: var(--space-2);
        margin: 0;
      }
      .fx-funnel div {
        padding: var(--space-2);
        border-radius: var(--radius-control);
        background: var(--bg-subtle);
        min-width: 0;
      }
      .fx-funnel dt {
        font-size: 0.7rem;
        color: var(--text-secondary);
      }
      .fx-funnel dd {
        margin: 2px 0 0;
        font-size: 1rem;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
      }
      .fx-lowdata {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-2);
        margin: 0;
        font-size: 0.76rem;
      }
      .fx-meta {
        margin: 0;
        font-size: 0.76rem;
      }
      @media (max-width: 640px) {
        .fx-funnel {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
      }
    `,
  ],
})
export class FactoryProjectsPage implements OnInit {
  private readonly api = inject(FactoryService);
  private readonly ws = inject(WorkspaceStore);
  private readonly createForm = viewChild<ProjectFormComponent>('createForm');

  readonly minVisitors = MIN_VISITORS_FOR_SIGNAL;
  readonly count = formatCount;
  readonly pct = (rate: number | null | undefined) => formatPercent(rate);
  readonly ago = (iso: string | null) => relativeTime(iso);
  readonly abs = absoluteTime;
  readonly plural = (n: number, word: string) => `${formatCount(n)} ${word}${n === 1 ? '' : 's'}`;

  readonly status = signal<FactoryStatus | null>(null);

  readonly overview = signal<FactoryOverview | null>(null);
  readonly overviewLoading = signal(false);
  readonly overviewError = signal<string | null>(null);

  readonly projects = signal<FactoryProject[]>([]);
  readonly projectsLoading = signal(false);
  readonly projectsError = signal<string | null>(null);

  readonly ideas = signal<StarredIdea[]>([]);
  readonly ideasLoading = signal(false);
  readonly ideasError = signal<string | null>(null);

  readonly creating = signal(false);
  readonly createError = signal<string | null>(null);

  readonly editingId = signal<string | null>(null);
  readonly editError = signal<string | null>(null);

  readonly busyId = signal<string | null>(null);
  readonly busyAction = signal<ProjectAction | null>(null);
  readonly copiedId = signal<string | null>(null);
  readonly dialog = signal<{ kind: DialogKind; project: FactoryProject } | null>(null);

  readonly groups = computed(() =>
    PROJECT_STATUSES.map((status) => ({
      status,
      projects: this.projects().filter((p) => p.status === status),
    }))
  );

  readonly dialogCopy = computed(() => {
    const d = this.dialog();
    if (!d) return { title: '', message: '', confirm: '', busy: '' };
    const url = d.project.pageUrl || d.project.slug;
    switch (d.kind) {
      case 'publish':
        return {
          title: `Request publish for ${d.project.name}?`,
          message: `Adds a publish request to the Approvals inbox. Nothing goes live yet. Once you approve it, ${url} becomes public; search engines stay blocked (noindex) until the index gate passes.`,
          confirm: 'Request publish',
          busy: 'Requesting…',
        };
      case 'pause':
        return {
          title: `Pause ${d.project.name}?`,
          message: `Takes ${url} offline right away. Visitors and the signup form stop working until it is published again. Existing leads are kept.`,
          confirm: 'Pause page',
          busy: 'Pausing…',
        };
      case 'kill':
        return {
          title: `Request kill for ${d.project.name}?`,
          message:
            'Adds a kill request to the Approvals inbox. The project stays live until you approve it there; after that it is stopped for good.',
          confirm: 'Request kill',
          busy: 'Requesting…',
        };
      case 'delete':
        return {
          title: `Delete ${d.project.name}?`,
          message: 'Permanently deletes this draft and its page copy. This cannot be undone.',
          confirm: 'Delete draft',
          busy: 'Deleting…',
        };
    }
  });

  ngOnInit(): void {
    this.loadStatus();
    this.loadOverview();
    this.loadProjects();
    this.loadIdeas();
  }

  loadStatus(): void {
    this.api.getStatus().subscribe({
      next: (s) => this.status.set(s),
      error: (err) => this.ws.notify(apiErrorMessage(err, 'Could not read factory status.'), 'error'),
    });
  }

  loadOverview(): void {
    this.overviewLoading.set(true);
    this.overviewError.set(null);
    this.api.getOverview().subscribe({
      next: (o) => {
        this.overview.set(o);
        this.overviewLoading.set(false);
      },
      error: (err) => {
        this.overviewError.set(apiErrorMessage(err, 'Could not load factory numbers.'));
        this.overviewLoading.set(false);
      },
    });
  }

  loadProjects(): void {
    this.projectsLoading.set(true);
    this.projectsError.set(null);
    this.api.getProjects().subscribe({
      next: (res) => {
        this.projects.set(res.projects ?? []);
        this.projectsLoading.set(false);
      },
      error: (err) => {
        this.projectsError.set(apiErrorMessage(err, 'Could not load projects.'));
        this.projectsLoading.set(false);
      },
    });
  }

  loadIdeas(): void {
    this.ideasLoading.set(true);
    this.ideasError.set(null);
    this.api.getStarredIdeas().subscribe({
      next: (res) => {
        this.ideas.set(res.ideas ?? []);
        this.ideasLoading.set(false);
      },
      error: (err) => {
        this.ideasError.set(apiErrorMessage(err, 'Could not load starred ideas.'));
        this.ideasLoading.set(false);
      },
    });
  }

  private refreshAll(): void {
    this.loadOverview();
    this.loadProjects();
  }

  groupTitle(status: ProjectStatus): string {
    return status === 'live' ? 'Live' : statusLabel(status);
  }

  hint(status: ProjectStatus): string {
    return GROUP_HINTS[status];
  }

  typeLabel(type: string): string {
    return TYPE_LABELS[type] ?? type;
  }

  lowData(p: FactoryProject): boolean {
    return (p.funnel?.uniqueVisitors ?? 0) < MIN_VISITORS_FOR_SIGNAL;
  }

  isBusy(id: string, action: ProjectAction): boolean {
    return this.busyId() === id && this.busyAction() === action;
  }

  private setBusy(id: string | null, action: ProjectAction | null = null): void {
    this.busyId.set(id);
    this.busyAction.set(action);
  }

  create(body: CreateProjectRequest): void {
    if (this.creating()) return;
    this.creating.set(true);
    this.createError.set(null);
    this.api.createProject(body).subscribe({
      next: (res) => {
        this.creating.set(false);
        this.createForm()?.reset();
        this.ws.notify(`Draft "${res.project.name}" created.`);
        this.refreshAll();
        this.loadIdeas();
      },
      error: (err) => {
        this.creating.set(false);
        this.createError.set(apiErrorMessage(err, 'Could not create the project.'));
      },
    });
  }

  startEdit(p: FactoryProject): void {
    this.editError.set(null);
    this.editingId.set(p._id);
  }

  cancelEdit(): void {
    this.editingId.set(null);
    this.editError.set(null);
  }

  saveEdit(p: FactoryProject, body: CreateProjectRequest): void {
    if (this.busyId()) return;
    this.setBusy(p._id, 'edit');
    this.editError.set(null);
    this.api.updateProject(p._id, { name: body.name, type: body.type, page: body.page }).subscribe({
      next: (res) => {
        this.setBusy(null);
        this.editingId.set(null);
        // Keep the funnel numbers: update responses may not include them.
        this.projects.update((list) =>
          list.map((x) => (x._id === p._id ? { ...x, ...res.project, funnel: res.project.funnel ?? x.funnel } : x))
        );
        this.ws.notify('Changes saved.');
      },
      error: (err) => {
        this.setBusy(null);
        this.editError.set(apiErrorMessage(err, 'Could not save changes.'));
      },
    });
  }

  openDialog(kind: DialogKind, project: FactoryProject): void {
    this.dialog.set({ kind, project });
  }

  runDialog(reason: string): void {
    const d = this.dialog();
    if (!d || this.busyId()) return;
    const { kind, project } = d;
    this.setBusy(project._id, kind);

    const done = (message: string) => {
      this.setBusy(null);
      this.dialog.set(null);
      this.ws.notify(message);
      this.refreshAll();
    };
    const fail = (err: unknown, fallback: string) => {
      this.setBusy(null);
      this.dialog.set(null);
      this.ws.notify(apiErrorMessage(err, fallback), 'error');
    };

    switch (kind) {
      case 'publish':
        this.api.requestPublish(project._id).subscribe({
          next: () => done('Publish requested. Approve it in the Approvals inbox.'),
          error: (err) => fail(err, 'Could not request publish.'),
        });
        break;
      case 'pause':
        this.api.pauseProject(project._id).subscribe({
          next: () => done(`${project.name} is paused.`),
          error: (err) => fail(err, 'Could not pause the project.'),
        });
        break;
      case 'kill':
        this.api.requestKill(project._id, reason).subscribe({
          next: () => done('Kill requested. Approve it in the Approvals inbox.'),
          error: (err) => fail(err, 'Could not request kill.'),
        });
        break;
      case 'delete':
        this.api.deleteProject(project._id).subscribe({
          next: () => {
            done(`Draft "${project.name}" deleted.`);
            this.loadIdeas();
          },
          error: (err) => fail(err, 'Could not delete the draft.'),
        });
        break;
    }
  }

  copyInternalLink(p: FactoryProject): void {
    if (this.busyId()) return;
    this.setBusy(p._id, 'copy');
    this.api.getInternalLink(p._id).subscribe({
      next: async (res) => {
        try {
          await navigator.clipboard.writeText(res.url);
          this.copiedId.set(p._id);
          this.ws.notify('Internal-traffic link copied. Visits through it are excluded from the funnel.', 'info');
          setTimeout(() => {
            if (this.copiedId() === p._id) this.copiedId.set(null);
          }, 2500);
        } catch {
          this.ws.notify('Your browser blocked clipboard access. Allow it and try again.', 'error');
        } finally {
          this.setBusy(null);
        }
      },
      error: (err) => {
        this.setBusy(null);
        this.ws.notify(apiErrorMessage(err, 'Could not get the internal-traffic link.'), 'error');
      },
    });
  }
}
