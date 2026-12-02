import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { IconComponent } from '../components/icon/icon.component';
import { ScanOptionsComponent } from '../components/scan-options/scan-options.component';
import { ServerStatusComponent } from '../components/server-status/server-status.component';
import { ThemeService } from '../services/theme.service';
import { WorkspaceStore } from '../services/workspace.store';

@Component({
  selector: 'app-settings-page',
  standalone: true,
  imports: [CommonModule, IconComponent, ScanOptionsComponent, ServerStatusComponent],
  template: `
    <div class="page">
      <section class="card">
        <div class="card-header">
          <div>
            <h2>Scan defaults</h2>
            <p>Used by manual scans, competitor research, one-liners and Auto-Radar.</p>
          </div>
        </div>
        <div class="card-content">
          <app-scan-options />
        </div>
      </section>

      <div class="page-grid-even">
        <section class="card">
          <div class="card-header">
            <div>
              <h2>Usage</h2>
              <p>Tracked across all scans</p>
            </div>
            <span class="kpi-icon"><app-icon name="coins" [size]="18" /></span>
          </div>
          <div class="card-content">
            <dl class="kv">
              <dt>Tavily credits used</dt>
              <dd>{{ ws.usageSummary()?.tracked?.tavilyCreditsTotal ?? 0 | number }}</dd>
              @if (ws.tavilyAccountText(); as acct) {
                <dt>Tavily account</dt>
                <dd>{{ acct }}</dd>
              }
              <dt>AI tokens used</dt>
              <dd>{{ ws.usageSummary()?.tracked?.geminiTotalTokensTotal ?? 0 | number }}</dd>
              @if (ws.lastScanUsage(); as last) {
                <dt>Last scan</dt>
                <dd>{{ last.gemini.totalTokens | number }} tokens · {{ last.tavilyCredits }} credits</dd>
              }
            </dl>
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <div>
              <h2>Appearance & access</h2>
              <p>Stored in this browser</p>
            </div>
          </div>
          <div class="list">
            <div class="list-item">
              <app-icon [name]="theme.isDark() ? 'moon' : 'sun'" [size]="18" />
              <div class="list-main">
                <strong>Dark mode</strong>
                <span>Switch between light and dark themes</span>
              </div>
              <button
                type="button"
                role="switch"
                class="switch"
                [class.on]="theme.isDark()"
                [attr.aria-checked]="theme.isDark()"
                (click)="theme.toggle()"
                aria-label="Toggle dark mode"
              ></button>
            </div>
            @if (ws.authRequired()) {
              <div class="list-item">
                <app-icon name="lock" [size]="18" />
                <div class="list-main">
                  <strong>Lock workspace</strong>
                  <span>Requires the passcode to open again</span>
                </div>
                <button type="button" class="btn btn-outline btn-sm" (click)="ws.lock()">Lock</button>
              </div>
            }
          </div>
        </section>
      </div>

      <section class="server-panel">
        <app-server-status mode="panel" [expanded]="true" [collapsible]="false" />
      </section>
    </div>
  `,
})
export class SettingsPage implements OnInit {
  readonly ws = inject(WorkspaceStore);
  readonly theme = inject(ThemeService);

  ngOnInit(): void {
    this.ws.loadUsage();
  }
}
