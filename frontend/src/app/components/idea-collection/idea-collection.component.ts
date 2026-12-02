import { CommonModule } from '@angular/common';
import { Component, Input, inject } from '@angular/core';
import { Idea } from '../../models/idea.model';
import { LayoutMode, WorkspaceStore } from '../../services/workspace.store';
import { IdeaCardComponent } from '../idea-card/idea-card.component';
import { IdeaSkeletonComponent } from '../idea-skeleton/idea-skeleton.component';

/** Renders a set of ideas as cards, a compact list, or a comparison table. */
@Component({
  selector: 'app-idea-collection',
  standalone: true,
  imports: [CommonModule, IdeaCardComponent, IdeaSkeletonComponent],
  templateUrl: './idea-collection.component.html',
})
export class IdeaCollectionComponent {
  readonly ws = inject(WorkspaceStore);

  @Input() ideas: Idea[] = [];
  @Input() layout: LayoutMode = 'grid';
  @Input() loading = false;
  @Input() skeletonCount = 3;

  get skeletons(): number[] {
    return Array.from({ length: this.skeletonCount }, (_, i) => i);
  }
}
