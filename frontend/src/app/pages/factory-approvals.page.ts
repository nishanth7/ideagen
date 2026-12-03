import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../components/icon/icon.component';
import { StatusBadgeComponent } from '../components/factory/status-badge.component';
import { absoluteTime, apiErrorMessage, relativeTime } from '../components/factory/factory-format';
import { ApprovalDecision, ApprovalKind, ApprovalStatus, FactoryApproval, ProjectPage } from '../models/factory.model';
import { FactoryService } from '../services/factory.service';
import { WorkspaceStore } from '../services/workspace.store';

const KIND_LABELS: Record<ApprovalKind, string> = {
  design: 'Design',
  publish: 'Publish',
  index: 'Index',
  broadcast: 'Broadcast',
  submission: 'Submission',
  spend: 'Spend',
  kill: 'Kill',
  graduate: 'Graduate',
};

const FILTERS: { value: ApprovalStatus; label: string }[] = [
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
];

@Component({
  selector: 'app-factory-approvals-page',
  standalone: true,
  imports: [RouterLink, IconComponent, StatusBadgeComponent],
  template: `
    <div class="page">
      <section class="card">
        <div class="toolbar">
          <div class="segmented" role="group" aria-label="Filter approvals by status">
            @for (f of filters; track f.value) {
              <button
                type="button"
                [class.active]="filter() === f.value"
                [attr.aria-pressed]="filter() === f.value"
                (click)="setFilter(f.value)"
              >
                {{ f.label }}
              </button>
            }
          </div>
          <span class="toolbar-spacer"></span>
          <button type="button" class="btn btn-ghost btn-sm" [disabled]="loading()" (click)="load()">
            <app-icon name="refresh" [size]="16" /> Refresh
          </button>
        </div>
      </section>

      <p class="muted intro">
        Every public or irreversible step waits here for you. Approve only what you have read: nothing is approved in
        bulk.
      </p>

      @if (loading() && approvals().length === 0) {
        @for (slot of [1, 2]; track slot) {
          <div class="card fx-skeleton-stack" aria-hidden="true">
            <span class="fx-skeleton tall"></span>
            <span class="fx-skeleton"></span>
            <span class="fx-skeleton block"></span>
          </div>
        }
        <span class="sr-only" role="status">Loading approvals…</span>
      } @else if (error()) {
        <div class="card card-content">
          <div class="fx-alert danger" role="alert">
            <app-icon name="alert" [size]="18" />
            <div class="fx-alert-body">{{ error() }}</div>
            <button type="button" class="btn btn-outline btn-sm" (click)="load()">Retry</button>
          </div>
        </div>
      } @else if (approvals().length === 0) {
        <div class="card empty">
          <span class="empty-icon"><app-icon name="inbox" /></span>
          @if (filter() === 'pending') {
            <h3>Inbox zero</h3>
            <p>Nothing is waiting for a decision. Requests appear here when you ask to publish or kill a project.</p>
            <a class="btn btn-outline" routerLink="/factory">Go to projects</a>
          } @else {
            <h3>No {{ filter() }} requests</h3>
            <p>Decisions you make show up here for the record.</p>
          }
        </div>
      } @else {
        <div class="ap-list" aria-live="polite">
          @for (a of approvals(); track a._id) {
            <article class="card ap-card" [attr.aria-labelledby]="'ap-' + a._id">
              <div class="card-header">
                <div class="ap-head">
                  <div class="chip-row">
                    <span class="badge info">{{ kindLabel(a.kind) }}</span>
                    @if (a.status !== 'pending') {
                      <app-status-badge [status]="a.status" />
                    }
                  </div>
                  <h2 [id]="'ap-' + a._id">{{ a.summary || action(a) }}</h2>
                  <p>
                    @if (a.project) {
                      <strong>{{ a.project.name }}</strong> · <code>{{ a.project.slug }}</code> ·
                    } @else {
                      Project removed ·
                    }
                    requested <span [title]="abs(a.requestedAt)">{{ ago(a.requestedAt) }}</span>
                  </p>
                </div>
              </div>

              <div class="card-content ap-body">
                <div class="fx-alert" [class.warn]="a.kind === 'kill'">
                  <app-icon [name]="a.kind === 'kill' ? 'alert' : 'info'" [size]="18" />
                  <div class="fx-alert-body">
                    <strong>{{ action(a) }}</strong>
                    <p>{{ consequence(a) }}</p>
                  </div>
                </div>

                @if (a.kind === 'publish' && pagePreview(a); as page) {
                  <section class="ap-preview" [attr.aria-label]="'Page preview for ' + (a.project?.name || 'project')">
                    <span class="field-label">What goes live</span>
                    <div class="ap-page">
                      <p class="ap-h">{{ page.headline || '(no headline)' }}</p>
                      @if (page.subheadline) {
                        <p class="ap-sub">{{ page.subheadline }}</p>
                      }
                      @if (page.bullets.length) {
                        <ul>
                          @for (b of page.bullets; track $index) {
                            <li>{{ b }}</li>
                          }
                        </ul>
                      }
                      <span class="ap-cta">{{ page.ctaLabel || 'Join the waitlist' }}</span>
                    </div>
                  </section>
                } @else if (reasonOf(a)) {
                  @let reason = reasonOf(a);
                  <p class="ap-reason"><span class="field-label">Reason</span> {{ reason }}</p>
                }

                @if (a.status === 'pending') {
                  <label class="field">
                    <span class="field-label">Note (optional)</span>
                    <textarea
                      class="input"
                      rows="2"
                      maxlength="500"
                      [value]="notes()[a._id] || ''"
                      [disabled]="savingId() === a._id"
                      (input)="setNote(a._id, $event)"
                      placeholder="Why you approved or rejected"
                    ></textarea>
                  </label>
                  @if (errors()[a._id]; as err) {
                    <div class="fx-alert danger" role="alert">
                      <app-icon name="alert" [size]="18" />
                      <div class="fx-alert-body">{{ err }}</div>
                    </div>
                  }
                } @else {
                  <dl class="kv">
                    <dt>Decided</dt>
                    <dd [title]="abs(a.decidedAt)">{{ ago(a.decidedAt) }}</dd>
                    @if (a.decidedBy) {
                      <dt>By</dt>
                      <dd>{{ a.decidedBy }}</dd>
                    }
                    @if (a.note) {
                      <dt>Note</dt>
                      <dd class="ap-note">{{ a.note }}</dd>
                    }
                  </dl>
                }
              </div>

              @if (a.status === 'pending') {
                <div class="card-actions">
                  <button
                    type="button"
                    class="btn btn-outline"
                    [disabled]="savingId() !== null"
                    (click)="decide(a, 'reject')"
                  >
                    {{ savingId() === a._id && savingDecision() === 'reject' ? 'Rejecting…' : 'Reject' }}
                  </button>
                  <button
                    type="button"
                    class="btn btn-primary"
                    [disabled]="savingId() !== null"
                    (click)="decide(a, 'approve')"
                  >
                    <app-icon name="check" [size]="16" />
                    {{ savingId() === a._id && savingDecision() === 'approve' ? 'Approving…' : 'Approve' }}
                  </button>
                </div>
              }
            </article>
          }
        </div>
      }
    </div>
  `,
  styles: [
    `
      .intro {
        margin: 0;
        font-size: 0.84rem;
      }
      .ap-list {
        display: flex;
        flex-direction: column;
        gap: var(--space-4);
      }
      .ap-head {
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
        min-width: 0;
      }
      .ap-head p {
        overflow-wrap: anywhere;
      }
      .ap-body {
        display: flex;
        flex-direction: column;
        gap: var(--space-4);
      }
      .ap-preview {
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
      }
      .ap-page {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: var(--space-2);
        padding: var(--space-4);
        border: 1px dashed var(--border-strong);
        border-radius: var(--radius-control);
        background: var(--bg-subtle);
      }
      .ap-page p,
      .ap-page ul {
        margin: 0;
      }
      .ap-page ul {
        padding-left: var(--space-5);
        font-size: 0.86rem;
        line-height: 1.5;
      }
      .ap-h {
        font-size: 1.05rem;
        font-weight: 700;
        overflow-wrap: anywhere;
      }
      .ap-sub {
        font-size: 0.88rem;
        color: var(--text-secondary);
        line-height: 1.5;
      }
      .ap-cta {
        display: inline-flex;
        padding: var(--space-1) var(--space-3);
        border-radius: var(--radius-control);
        border: 1px solid var(--accent-blue);
        background: var(--accent-blue-soft);
        color: var(--accent-blue);
        font-size: 0.82rem;
        font-weight: 600;
      }
      .ap-reason {
        display: flex;
        flex-direction: column;
        gap: var(--space-1);
        margin: 0;
        font-size: 0.88rem;
      }
      .ap-note {
        text-align: left;
        font-weight: 400;
        white-space: pre-wrap;
      }
    `,
  ],
})
export class FactoryApprovalsPage implements OnInit {
  private readonly api = inject(FactoryService);
  private readonly ws = inject(WorkspaceStore);

  readonly filters = FILTERS;
  readonly ago = (iso: string | null) => relativeTime(iso);
  readonly abs = absoluteTime;

  readonly filter = signal<ApprovalStatus>('pending');
  readonly approvals = signal<FactoryApproval[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly notes = signal<Record<string, string>>({});
  readonly errors = signal<Record<string, string>>({});
  readonly savingId = signal<string | null>(null);
  readonly savingDecision = signal<ApprovalDecision | null>(null);

  private loadSeq = 0;

  ngOnInit(): void {
    this.load();
  }

  setFilter(status: ApprovalStatus): void {
    if (this.filter() === status) return;
    this.filter.set(status);
    this.approvals.set([]);
    this.load();
  }

  load(): void {
    const seq = ++this.loadSeq;
    this.loading.set(true);
    this.error.set(null);
    this.api.getApprovals(this.filter()).subscribe({
      next: (res) => {
        if (seq !== this.loadSeq) return;
        this.approvals.set(res.approvals ?? []);
        this.loading.set(false);
      },
      error: (err) => {
        if (seq !== this.loadSeq) return;
        this.error.set(apiErrorMessage(err, 'Could not load approvals.'));
        this.loading.set(false);
      },
    });
  }

  kindLabel(kind: ApprovalKind): string {
    return KIND_LABELS[kind] ?? kind;
  }

  private where(a: FactoryApproval): string {
    return a.project?.pageUrl || a.project?.slug || 'this project';
  }

  action(a: FactoryApproval): string {
    switch (a.kind) {
      case 'publish':
        return `Publish to ${this.where(a)}`;
      case 'kill':
        return `Kill ${a.project?.name ?? 'project'} and take ${this.where(a)} offline`;
      case 'index':
        return `Allow search engines to index ${this.where(a)}`;
      default:
        return `${this.kindLabel(a.kind)} for ${a.project?.name ?? 'project'}`;
    }
  }

  consequence(a: FactoryApproval): string {
    switch (a.kind) {
      case 'publish':
        return 'The page below becomes public and starts collecting double opt-in signups. Search engines stay blocked (noindex).';
      case 'kill':
        return 'The page goes offline for good and the project moves to Killed. Existing leads are kept.';
      case 'index':
        return 'Removes noindex so search engines can list the page.';
      default:
        return 'Nothing happens until you approve.';
    }
  }

  pagePreview(a: FactoryApproval): ProjectPage | null {
    const payload = a.payload as { page?: Partial<ProjectPage> } & Partial<ProjectPage>;
    if (!payload || typeof payload !== 'object') return null;
    const page = payload.page && typeof payload.page === 'object' ? payload.page : payload;
    const text = (v: unknown) => (typeof v === 'string' ? v : '');
    const bullets = Array.isArray(page.bullets) ? page.bullets.filter((b): b is string => typeof b === 'string') : [];
    if (!text(page.headline) && !text(page.subheadline) && !bullets.length) return null;
    return {
      headline: text(page.headline),
      subheadline: text(page.subheadline),
      bullets,
      ctaLabel: text(page.ctaLabel),
    };
  }

  reasonOf(a: FactoryApproval): string | null {
    const reason = (a.payload as { reason?: unknown } | null)?.reason;
    return typeof reason === 'string' && reason.trim() ? reason : null;
  }

  setNote(id: string, event: Event): void {
    const value = (event.target as HTMLTextAreaElement).value;
    this.notes.update((n) => ({ ...n, [id]: value }));
  }

  decide(a: FactoryApproval, decision: ApprovalDecision): void {
    if (this.savingId()) return;
    this.savingId.set(a._id);
    this.savingDecision.set(decision);
    this.errors.update((e) => ({ ...e, [a._id]: '' }));
    this.api.decideApproval(a._id, decision, this.notes()[a._id]).subscribe({
      next: () => {
        this.savingId.set(null);
        this.savingDecision.set(null);
        this.ws.notify(
          decision === 'approve'
            ? `Approved: ${this.action(a)}.`
            : `Rejected the ${this.kindLabel(a.kind).toLowerCase()} request.`,
          decision === 'approve' ? 'success' : 'info'
        );
        this.load();
      },
      error: (err) => {
        this.savingId.set(null);
        this.savingDecision.set(null);
        this.errors.update((e) => ({ ...e, [a._id]: apiErrorMessage(err, 'Could not save the decision.') }));
      },
    });
  }
}
