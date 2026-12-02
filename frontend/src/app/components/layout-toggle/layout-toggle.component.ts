import { Component, inject } from '@angular/core';
import { LayoutMode, WorkspaceStore } from '../../services/workspace.store';
import { IconComponent } from '../icon/icon.component';

@Component({
  selector: 'app-layout-toggle',
  standalone: true,
  imports: [IconComponent],
  template: `
    <div class="segmented" role="group" aria-label="Layout">
      @for (opt of options; track opt.id) {
        @if (opt.id !== 'table' || !ws.isCompact()) {
          <button
            type="button"
            [class.active]="ws.effectiveLayout() === opt.id"
            (click)="ws.setLayoutMode(opt.id)"
            [attr.aria-label]="opt.label + ' view'"
            [title]="opt.label"
          >
            <app-icon [name]="opt.icon" [size]="16" />
            <span class="lt-label">{{ opt.label }}</span>
          </button>
        }
      }
    </div>
  `,
  styles: ['@media (max-width: 640px){.lt-label{display:none}}'],
})
export class LayoutToggleComponent {
  readonly ws = inject(WorkspaceStore);
  readonly options: { id: LayoutMode; label: string; icon: string }[] = [
    { id: 'grid', label: 'Cards', icon: 'grid' },
    { id: 'list', label: 'List', icon: 'list' },
    { id: 'table', label: 'Table', icon: 'table' },
  ];
}
