import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { IconComponent } from '../components/icon/icon.component';
import { ConfirmDialogComponent } from '../components/factory/confirm-dialog.component';
import { StatusBadgeComponent } from '../components/factory/status-badge.component';
import { apiErrorMessage, formatCount, formatPercent } from '../components/factory/factory-format';
import { EmailGateReason, EmailHealthResponse } from '../models/factory.model';
import { FactoryService } from '../services/factory.service';
import { WorkspaceStore } from '../services/workspace.store';

const GATE_REASONS: Record<EmailGateReason, string> = {
  paused: 'Sending is paused by you.',
  health_stop: 'Stopped automatically: complaint or bounce rate crossed the stop threshold.',
  daily_cap: "Today's warm-up cap is reached. Sending resumes tomorrow.",
};

@Component({
  selector: 'app-factory-email-health-page',
  standalone: true,
  imports: [IconComponent, StatusBadgeComponent, ConfirmDialogComponent],
  template: `
    <div class="page">
      @if (loading() && !data()) {
        <div class="kpi-grid" aria-hidden="true">
          @for (slot of [1, 2, 3, 4]; track slot) {
            <div class="card kpi">
              <span class="fx-skeleton"></span>
              <span class="fx-skeleton tall"></span>
            </div>
          }
        </div>
        <div class="card fx-skeleton-stack" aria-hidden="true">
          <span class="fx-skeleton block"></span>
        </div>
        <span class="sr-only" role="status">Loading email health…</span>
      } @else if (error() && !data()) {
        <div class="card card-content">
          <div class="fx-alert danger" role="alert">
            <app-icon name="alert" [size]="18" />
            <div class="fx-alert-body">{{ error() }}</div>
            <button type="button" class="btn btn-outline btn-sm" (click)="load()">Retry</button>
          </div>
        </div>
      } @else if (data()) {
        @let d = data()!;
        @if (!d.configured) {
          <div class="fx-alert warn" role="status">
            <app-icon name="alert" [size]="18" />
            <div class="fx-alert-body">
              <strong>Resend is not configured</strong>
              <p>Set the Resend API key on the server to send confirmation emails. Until then, signups stay pending.</p>
            </div>
          </div>
        }
        @if (error()) {
          <div class="fx-alert danger" role="alert">
            <app-icon name="alert" [size]="18" />
            <div class="fx-alert-body">{{ error() }}</div>
          </div>
        }

        <section class="card">
          <div class="card-header">
            <div>
              <h2>Sending</h2>
              <p>
                @if (d.gate.allowed) {
                  Emails are going out normally.
                } @else {
                  {{ gateReason(d.gate.reason) }}
                }
              </p>
            </div>
            <div class="send-switch">
              <span class="field-label" aria-hidden="true">{{ d.paused ? 'Paused' : 'Sending on' }}</span>
              <button
                type="button"
                role="switch"
                class="switch"
                [class.on]="!d.paused"
                [attr.aria-checked]="!d.paused"
                [disabled]="saving()"
                aria-label="Email sending"
                (click)="onToggle()"
              ></button>
            </div>
          </div>
          <div class="card-content">
            <dl class="kv">
              <dt>Health</dt>
              <dd><app-status-badge [status]="d.health.state" /></dd>
              <dt>Gate</dt>
              <dd>
                @if (d.gate.allowed) {
                  <span class="badge success">Open</span>
                } @else {
                  <span class="badge warn">Closed</span>
                }
              </dd>
            </dl>
            @if (d.health.reasons.length) {
              <ul class="reasons">
                @for (r of d.health.reasons; track $index) {
                  <li>{{ r }}</li>
                }
              </ul>
            }
          </div>
        </section>

        <section class="kpi-grid" aria-label="Deliverability numbers">
          <div class="card kpi">
            <div class="kpi-top">
              <span>Warm-up day</span><span class="kpi-icon"><app-icon name="history" [size]="18" /></span>
            </div>
            <span class="kpi-value">{{ count(d.warmup.day) }}</span>
            <span class="kpi-sub">
              @if (d.warmup.startDay) {
                Started {{ d.warmup.startDay }}
              } @else {
                Starts with the first send
              }
            </span>
          </div>
          <div class="card kpi">
            <div class="kpi-top">
              <span>Sent today</span><span class="kpi-icon green"><app-icon name="mail" [size]="18" /></span>
            </div>
            <span class="kpi-value"
              >{{ count(d.warmup.sentToday) }} <small>/ {{ count(d.warmup.cap) }}</small></span
            >
            <div
              class="progress"
              role="progressbar"
              aria-label="Daily cap used"
              [attr.aria-valuenow]="d.warmup.sentToday"
              aria-valuemin="0"
              [attr.aria-valuemax]="d.warmup.cap"
            >
              <div [style.width.%]="capPct()"></div>
            </div>
          </div>
          <div class="card kpi">
            <div class="kpi-top">
              <span>Complaint rate</span><span class="kpi-icon amber"><app-icon name="alert" [size]="18" /></span>
            </div>
            <span class="kpi-value">{{ d.window.sent ? pct(d.health.complaintRate) : '—' }}</span>
            <span class="kpi-sub">{{ count(d.window.complaints) }} of {{ count(d.window.sent) }} · alarm at 0.1%</span>
          </div>
          <div class="card kpi">
            <div class="kpi-top">
              <span>Bounce rate</span><span class="kpi-icon violet"><app-icon name="refresh" [size]="18" /></span>
            </div>
            <span class="kpi-value">{{ d.window.sent ? pct(d.health.bounceRate) : '—' }}</span>
            <span class="kpi-sub">{{ count(d.window.bounces) }} of {{ count(d.window.sent) }} · alarm at 2%</span>
          </div>
        </section>
        <p class="muted window-note">
          Rates cover the last {{ d.window.days }} days ({{ count(d.window.sent) }} sent).
          @if (d.window.sent < 100) {
            <span class="badge warn">Not enough data</span>
          }
        </p>

        <section class="card" aria-labelledby="history-title">
          <div class="card-header">
            <div>
              <h2 id="history-title">Last 30 days</h2>
              <p>Daily delivery events reported by Resend.</p>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" [disabled]="loading()" (click)="load()">
              <app-icon name="refresh" [size]="16" /> Refresh
            </button>
          </div>
          @if (d.history.length === 0) {
            <div class="empty">
              <span class="empty-icon"><app-icon name="mail" /></span>
              <h3>No emails sent yet</h3>
              <p>History fills in once confirmation emails start going out.</p>
            </div>
          } @else {
            <div class="history-scroll">
              <table class="oneui-table history">
                <thead>
                  <tr>
                    <th scope="col">Day</th>
                    <th scope="col" class="num">Sent</th>
                    <th scope="col" class="num">Delivered</th>
                    <th scope="col" class="num">Bounces</th>
                    <th scope="col" class="num">Soft bounces</th>
                    <th scope="col" class="num">Complaints</th>
                    <th scope="col" class="num">Deferred</th>
                    <th scope="col" class="num">Failed</th>
                  </tr>
                </thead>
                <tbody>
                  @for (h of d.history; track h.day) {
                    <tr>
                      <th scope="row" class="col-nowrap">{{ h.day }}</th>
                      <td class="num">{{ count(h.sent) }}</td>
                      <td class="num">{{ count(h.delivered) }}</td>
                      <td class="num" [class.bad]="h.bounces > 0">{{ count(h.bounces) }}</td>
                      <td class="num">{{ count(h.softBounces) }}</td>
                      <td class="num" [class.bad]="h.complaints > 0">{{ count(h.complaints) }}</td>
                      <td class="num">{{ count(h.deferred) }}</td>
                      <td class="num" [class.bad]="h.failed > 0">{{ count(h.failed) }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </section>
      }
    </div>

    @if (confirmResume()) {
      <app-confirm-dialog
        title="Resume sending?"
        [message]="resumeMessage()"
        confirmLabel="Resume sending"
        busyLabel="Resuming…"
        [busy]="saving()"
        (confirmed)="setPaused(false)"
        (cancelled)="confirmResume.set(false)"
      />
    }
  `,
  styles: [
    `
      .send-switch {
        display: flex;
        align-items: center;
        gap: var(--space-2);
      }
      .reasons {
        margin: var(--space-3) 0 0;
        padding-left: var(--space-5);
        font-size: 0.86rem;
        line-height: 1.5;
        color: var(--warning-text);
      }
      .kpi-value small {
        font-size: 0.9rem;
        font-weight: 600;
        color: var(--text-secondary);
      }
      .window-note {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-2);
        margin: 0;
        font-size: 0.82rem;
      }
      .history-scroll {
        overflow-x: auto;
      }
      .history {
        min-width: 680px;
      }
      .history th[scope='row'] {
        font-size: 0.86rem;
        font-weight: 600;
        text-transform: none;
        letter-spacing: 0;
        color: var(--text-primary);
        background: transparent;
      }
      .num {
        text-align: right;
        font-variant-numeric: tabular-nums;
      }
      .bad {
        color: var(--danger-text);
        font-weight: 700;
      }
    `,
  ],
})
export class FactoryEmailHealthPage implements OnInit {
  private readonly api = inject(FactoryService);
  private readonly ws = inject(WorkspaceStore);

  readonly count = formatCount;
  readonly pct = (rate: number) => formatPercent(rate, true);

  readonly data = signal<EmailHealthResponse | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly saving = signal(false);
  readonly confirmResume = signal(false);

  readonly capPct = computed(() => {
    const w = this.data()?.warmup;
    if (!w || w.cap <= 0) return 0;
    return Math.min(100, Math.round((w.sentToday / w.cap) * 100));
  });

  readonly resumeMessage = computed(() => {
    const d = this.data();
    const base = 'Confirmation emails start going out again, up to today’s warm-up cap.';
    if (d && d.health.state !== 'ok') {
      return `${base} Health is "${d.health.state}": sending more while rates are high can hurt the domain's reputation.`;
    }
    return base;
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.getEmailHealth().subscribe({
      next: (res) => {
        this.data.set(res);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(apiErrorMessage(err, 'Could not load email health.'));
        this.loading.set(false);
      },
    });
  }

  gateReason(reason: EmailGateReason | null): string {
    return reason ? (GATE_REASONS[reason] ?? 'Sending is blocked.') : 'Sending is blocked.';
  }

  onToggle(): void {
    const d = this.data();
    if (!d || this.saving()) return;
    if (d.paused) this.confirmResume.set(true);
    else this.setPaused(true);
  }

  setPaused(paused: boolean): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    this.api.setEmailPaused(paused).subscribe({
      next: (res) => {
        this.data.set(res);
        this.saving.set(false);
        this.confirmResume.set(false);
        this.ws.notify(paused ? 'Sending paused.' : 'Sending resumed.', paused ? 'info' : 'success');
      },
      error: (err) => {
        this.saving.set(false);
        this.confirmResume.set(false);
        this.error.set(apiErrorMessage(err, paused ? 'Could not pause sending.' : 'Could not resume sending.'));
      },
    });
  }
}
