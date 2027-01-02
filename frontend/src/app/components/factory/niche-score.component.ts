import { Component, computed, input } from '@angular/core';
import { NicheScore } from '../../models/factory.model';
import { StatusBadgeComponent } from './status-badge.component';

/** Gate 0 breakdown: the suggestion, why, and what each check is based on. */
@Component({
  selector: 'app-niche-score',
  standalone: true,
  imports: [StatusBadgeComponent],
  templateUrl: './niche-score.component.html',
  styleUrl: './niche-score.component.scss',
})
export class NicheScoreComponent {
  readonly score = input.required<NicheScore>();

  readonly reasonsTitle = computed(() => {
    switch (this.score().recommendation) {
      case 'needs_evidence':
        return 'Find out first';
      case 'park':
        return 'Why park it';
      default:
        return 'Why pursue it';
    }
  });

  readonly basis = computed(() => {
    const { knownCriteria, criteria } = this.score();
    return `Based on ${knownCriteria} of ${criteria.length} checks`;
  });
}
