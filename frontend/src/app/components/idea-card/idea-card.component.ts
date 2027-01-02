import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output, signal } from '@angular/core';
import { Idea } from '../../models/idea.model';
import { nicheScoreLabel } from '../factory/factory-format';
import { NicheScoreComponent } from '../factory/niche-score.component';
import { StatusBadgeComponent } from '../factory/status-badge.component';

const FREE_WORKAROUNDS =
  /^(e-?mails?|spreadsheets?|(microsoft )?excel|google (sheets|docs|forms|drive|calendar)|gmail|outlook|whatsapp|sms|text messages?|phone calls?|paper|pen and paper|notebooks?|manual( work)?)$/i;

const WORKAROUND_WORDS = /\b(spreadsheets?|excel|paper|whiteboards?|notebooks?|handwritten|manual(ly)?|by hand)\b/i;

@Component({
  selector: 'app-idea-card',
  standalone: true,
  imports: [CommonModule, NicheScoreComponent, StatusBadgeComponent],
  templateUrl: './idea-card.component.html',
  styleUrl: './idea-card.component.scss',
})
export class IdeaCardComponent {
  @Input({ required: true }) idea!: Idea;
  @Input() isBusy = false;
  @Input() isResearchingCompetitors = false;
  /** Current step of a running evidence search; null when none is running. */
  @Input() evidenceStep: string | null = null;
  @Input() layout: 'grid' | 'list' = 'grid';

  @Output() bookmarkToggle = new EventEmitter<string>();
  @Output() deleteClick = new EventEmitter<string>();
  @Output() researchCompetitorsClick = new EventEmitter<string>();
  @Output() findEvidenceClick = new EventEmitter<string>();
  /** Fired the first time details are expanded (implicit interest signal). */
  @Output() detailsOpened = new EventEmitter<string>();
  @Output() sourceClick = new EventEmitter<{ ideaId: string; url: string }>();

  readonly nicheScoreLabel = nicheScoreLabel;

  private detailsOpenReported = false;

  get personalFit(): number | null {
    const fit = this.idea?.personalFit;
    return typeof fit === 'number' ? fit : null;
  }

  get personalFitTitle(): string {
    const reasons = this.idea?.personalFitReasons ?? [];
    return reasons.length
      ? 'Why: ' + reasons.join('; ')
      : 'How well this matches what you star, delete and search for.';
  }

  onSourceClick(url: string): void {
    this.sourceClick.emit({ ideaId: this.idea._id, url });
  }

  readonly showDetails = signal(false);

  get hasCompetitors(): boolean {
    return (this.idea.similarProducts?.length ?? 0) > 0;
  }

  get hasScorecard(): boolean {
    return Boolean(this.idea.validationScorecard?.totalScore);
  }

  /** Tools people normally pay for; email or a spreadsheet is no proof of spending. */
  get paidTools(): string[] {
    return (this.idea.incumbentTools ?? []).filter(
      (tool) => !FREE_WORKAROUNDS.test(tool.trim()) && !WORKAROUND_WORDS.test(tool)
    );
  }

  /** Audience size in plain words; null until the evidence check has confirmed the idea. */
  get reachLabel(): string | null {
    if (this.idea.verification?.status !== 'supported') return null;
    const consumer = this.idea.buyerType === 'consumer';
    switch (this.idea.audienceReach) {
      case 'mass':
        return consumer ? 'Millions of consumers' : 'Most small businesses';
      case 'industry':
        return consumer ? 'Large consumer group' : 'One large industry';
      case 'narrow':
        return 'Small audience';
      default:
        return null;
    }
  }

  readonly reachTitle =
    'AI estimate of how many businesses or people share this problem, raised by separate communities and signs that people already pay.';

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
    if (this.showDetails() && !this.detailsOpenReported) {
      this.detailsOpenReported = true;
      this.detailsOpened.emit(this.idea._id);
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

  onResearchCompetitors(): void {
    if (!this.isBusy && !this.isResearchingCompetitors) {
      this.researchCompetitorsClick.emit(this.idea._id);
    }
  }
}
