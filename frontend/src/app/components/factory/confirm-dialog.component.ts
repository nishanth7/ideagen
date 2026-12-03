import { AfterViewInit, Component, ElementRef, OnDestroy, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

let dialogSeq = 0;

/**
 * Confirm dialog for destructive or outward-facing actions. The message must state the consequence.
 * Render it with `@if`; focus moves into the dialog on open and returns to the trigger on close.
 */
@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div
      class="cd-backdrop"
      tabindex="-1"
      (click)="$event.target === $event.currentTarget && cancel()"
      (keydown.escape)="cancel()"
    >
      <div
        class="cd-modal"
        role="dialog"
        aria-modal="true"
        [attr.aria-labelledby]="titleId"
        [attr.aria-describedby]="bodyId"
      >
        <h3 [id]="titleId">{{ title() }}</h3>
        <p class="cd-body" [id]="bodyId">{{ message() }}</p>
        @if (reasonLabel()) {
          <label class="field">
            <span class="field-label">{{ reasonLabel() }}</span>
            <textarea
              class="input cd-textarea"
              rows="3"
              maxlength="500"
              [ngModel]="reason()"
              (ngModelChange)="reason.set($event)"
              [placeholder]="reasonPlaceholder()"
            ></textarea>
          </label>
        }
        <div class="cd-actions">
          <button type="button" class="btn btn-ghost" [disabled]="busy()" (click)="cancel()">Cancel</button>
          <button
            type="button"
            class="btn"
            [class.btn-danger]="tone() === 'danger'"
            [class.btn-primary]="tone() !== 'danger'"
            [disabled]="busy()"
            (click)="confirmed.emit(reason().trim())"
          >
            {{ busy() ? busyLabel() : confirmLabel() }}
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      .cd-backdrop {
        position: fixed;
        inset: 0;
        z-index: 120;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: var(--space-4);
        background: color-mix(in srgb, var(--bg-app) 35%, transparent);
        backdrop-filter: blur(2px);
      }
      .cd-modal {
        width: min(480px, 100%);
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
        padding: var(--space-6);
        border-radius: var(--radius-modal);
        border: 1px solid var(--border-subtle);
        background: var(--bg-card);
        color: var(--text-primary);
        box-shadow: var(--shadow-card-hover);
      }
      h3 {
        margin: 0;
        font-size: 1.1rem;
      }
      .cd-body {
        margin: 0;
        font-size: 0.88rem;
        line-height: 1.5;
        color: var(--text-secondary);
      }
      .cd-textarea {
        padding: var(--space-2) var(--space-3);
        resize: vertical;
        font-family: inherit;
      }
      .cd-actions {
        display: flex;
        justify-content: flex-end;
        flex-wrap: wrap;
        gap: var(--space-2);
        margin-top: var(--space-1);
      }
    `,
  ],
})
export class ConfirmDialogComponent implements AfterViewInit, OnDestroy {
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly trigger = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;

  readonly title = input.required<string>();
  readonly message = input.required<string>();
  readonly confirmLabel = input('Confirm');
  readonly busyLabel = input('Working…');
  readonly tone = input<'primary' | 'danger'>('primary');
  readonly busy = input(false);
  /** When set, shows an optional free-text field (e.g. a kill reason) passed to `confirmed`. */
  readonly reasonLabel = input<string | null>(null);
  readonly reasonPlaceholder = input('');

  readonly confirmed = output<string>();
  readonly cancelled = output<void>();

  readonly reason = signal('');
  readonly titleId = `cd-title-${++dialogSeq}`;
  readonly bodyId = `cd-body-${dialogSeq}`;

  ngAfterViewInit(): void {
    const root = this.host.nativeElement as HTMLElement;
    const target = root.querySelector<HTMLElement>('textarea') ?? root.querySelector<HTMLElement>('.cd-actions .btn');
    target?.focus();
  }

  ngOnDestroy(): void {
    this.trigger?.focus?.();
  }

  cancel(): void {
    if (!this.busy()) this.cancelled.emit();
  }
}
