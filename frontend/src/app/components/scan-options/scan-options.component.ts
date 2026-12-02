import { Component, inject } from '@angular/core';
import { WorkspaceStore } from '../../services/workspace.store';

/** Search source, depth and AI provider pickers (used by Discover and Settings). */
@Component({
  selector: 'app-scan-options',
  standalone: true,
  template: `
    <div class="scan-options">
      <div class="field">
        <span class="field-label">Search source</span>
        <div class="option-tiles">
          @for (opt of ws.searchEngineOptions; track opt.id) {
            <button
              type="button"
              class="option-tile"
              [class.active]="ws.selectedSearchEngine() === opt.id"
              [disabled]="ws.isScanning()"
              (click)="ws.selectSearchEngine(opt.id)"
            >
              <strong>{{ opt.label }}</strong>
              <span>{{ opt.hint }}</span>
            </button>
          }
        </div>
      </div>

      <div class="field">
        <span class="field-label">Research depth</span>
        <div class="option-tiles">
          @for (opt of ws.researchDepthOptions; track opt.id) {
            <button
              type="button"
              class="option-tile"
              [class.active]="ws.selectedDepth() === opt.id"
              [disabled]="ws.isScanning()"
              (click)="ws.selectDepth(opt.id)"
            >
              <strong>{{ opt.label }}</strong>
              <span>{{ opt.hint }}</span>
            </button>
          }
        </div>
      </div>

      <div class="field">
        <span class="field-label">AI provider</span>
        <div class="segmented full">
          @for (opt of ws.providerOptions; track opt.id) {
            <button
              type="button"
              [class.active]="ws.selectedProvider() === opt.id"
              [disabled]="ws.isScanning()"
              (click)="ws.selectProvider(opt.id)"
            >
              {{ opt.label }}
            </button>
          }
        </div>
        @if (agyMissing()) {
          <span class="field-hint">
            <code>agy</code> was not found on the server PATH. Auto mode will use Gemini only.
          </span>
        }
      </div>
    </div>
  `,
  styles: [
    `
      .scan-options {
        --tile-min: 104px;
        display: grid;
        grid-template-columns: minmax(0, 1.35fr) minmax(0, 0.9fr) minmax(0, 1.1fr);
        gap: 18px;
      }
      :host-context(.options-stacked) .scan-options {
        grid-template-columns: minmax(0, 1fr);
      }
      @media (max-width: 1100px) {
        .scan-options {
          grid-template-columns: minmax(0, 1fr);
        }
      }
    `,
  ],
})
export class ScanOptionsComponent {
  readonly ws = inject(WorkspaceStore);

  agyMissing(): boolean {
    const p = this.ws.usageSummary()?.providers;
    return !!p && !p.antigravityCli?.available && this.ws.selectedProvider() !== 'gemini';
  }
}
