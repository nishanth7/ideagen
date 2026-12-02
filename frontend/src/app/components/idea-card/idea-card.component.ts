import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output, signal } from '@angular/core';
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
  @Input() isResearchingCompetitors = false;
  @Input() layout: 'grid' | 'list' = 'grid';

  @Output() bookmarkToggle = new EventEmitter<string>();
  @Output() deleteClick = new EventEmitter<string>();
  @Output() researchCompetitorsClick = new EventEmitter<string>();

  readonly showDetails = signal(false);

  get hasCompetitors(): boolean {
    return (this.idea.similarProducts?.length ?? 0) > 0;
  }

  get hasScorecard(): boolean {
    return Boolean(this.idea.validationScorecard?.totalScore);
  }

  get hasDetails(): boolean {
    return (
      this.hasScorecard ||
      (this.idea.evidenceQuotes?.length ?? 0) > 0
    );
  }

  get scoreClass(): string {
    if (this.hasScorecard) {
      const total = this.idea.validationScorecard!.totalScore;
      if (total >= 38) return 'score-high';
      if (total >= 28) return 'score-mid';
      return 'score-low';
    }
    const score = this.idea.willingnessToPayScore;
    if (score >= 8) return 'score-high';
    if (score >= 5) return 'score-mid';
    return 'score-low';
  }

  get evidenceScore(): number | null {
    return this.idea.validationScorecard?.evidenceScore ?? null;
  }

  get verificationLabel(): string | null {
    switch (this.idea.verification?.status) {
      case 'supported':
        return 'Evidence checked';
      case 'unchecked':
        return 'Evidence not checked';
      default:
        return null;
    }
  }

  get verificationTitle(): string {
    const v = this.idea.verification;
    if (!v) return '';
    if (v.status === 'supported') {
      return `A second AI pass confirmed the cited posts show this problem${v.confidence ? ` (confidence ${v.confidence}/10)` : ''}. ${v.reason}`.trim();
    }
    return 'The evidence check did not run for this idea; review the cited posts yourself.';
  }

  competitorVerificationLabel(v?: string): string {
    if (v === 'live-signal') return 'Seen in live search';
    if (v === 'site-checked') return 'Website checked';
    return 'Unverified';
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

  toggleDetails(): void {
    this.showDetails.update((v) => !v);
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

  onResearchCompetitors(): void {
    if (!this.isBusy && !this.isResearchingCompetitors) {
      this.researchCompetitorsClick.emit(this.idea._id);
    }
  }
}
