import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { Idea } from '../../models/idea.model';

@Component({
  selector: 'app-idea-card',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './idea-card.component.html',
  styleUrl: './idea-card.component.scss',
})
export class IdeaCardComponent {
  @Input({ required: true }) idea!: Idea;
  @Input() isBusy = false;

  @Output() bookmarkToggle = new EventEmitter<string>();
  @Output() deleteClick = new EventEmitter<string>();

  get scoreClass(): string {
    const score = this.idea.willingnessToPayScore;
    if (score >= 8) return 'score-high';
    if (score >= 5) return 'score-mid';
    return 'score-low';
  }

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

  onToggleBookmark(): void {
    if (!this.isBusy) {
      this.bookmarkToggle.emit(this.idea._id);
    }
  }

  onDelete(): void {
    if (!this.isBusy) {
      this.deleteClick.emit(this.idea._id);
    }
  }
}
