import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { TavilyResult } from '../../models/idea.model';

@Component({
  selector: 'app-tavily-card',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './tavily-card.component.html',
  styleUrl: './tavily-card.component.scss',
})
export class TavilyCardComponent {
  @Input({ required: true }) result!: TavilyResult;
  @Input() isBusy = false;
  @Input() layout: 'grid' | 'list' = 'grid';

  @Output() deleteClick = new EventEmitter<string>();

  formatSourceLabel(url: string): string {
    try {
      const parsed = new URL(url);
      const host = parsed.hostname.replace(/^www\./, '');
      if (host === 'reddit.com' || host.endsWith('.reddit.com')) {
        const match = parsed.pathname.match(/^\/r\/([^/]+)/);
        return match ? `r/${match[1]}` : 'reddit.com';
      }
      return host;
    } catch {
      return 'Source';
    }
  }

  onDelete(): void {
    if (!this.isBusy) {
      this.deleteClick.emit(this.result._id);
    }
  }
}
