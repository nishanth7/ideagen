import { Component, computed, input } from '@angular/core';
import { statusLabel, statusTone } from './factory-format';

/** Status badge with the shared factory mapping (UI_STANDARDS §9). Always carries text, never color alone. */
@Component({
  selector: 'app-status-badge',
  standalone: true,
  template: `<span [class]="'badge ' + tone()">{{ text() }}</span>`,
})
export class StatusBadgeComponent {
  readonly status = input.required<string | null | undefined>();
  readonly label = input<string | null>(null);

  readonly tone = computed(() => statusTone(this.status()));
  readonly text = computed(() => this.label() ?? statusLabel(this.status()));
}
