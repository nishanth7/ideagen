import { Component, OnInit, computed, input, output, signal } from '@angular/core';
import { IconComponent } from '../icon/icon.component';
import { nicheScoreLabel } from './factory-format';
import { NicheScoreComponent } from './niche-score.component';
import {
  CreateProjectRequest,
  FactoryProject,
  PROJECT_TYPES,
  ProjectPage,
  ProjectType,
  StarredIdea,
} from '../../models/factory.model';

export const LIMITS = { name: 60, slug: 40, headline: 120, subheadline: 280, bullet: 140, cta: 40, bullets: 5 };

/** Mirrors the server rule: 3–40 lowercase letters, numbers or hyphens, alphanumeric at both ends. */
const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/;

export function slugify(text: string): string {
  return String(text || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
}

type FieldKey = 'name' | 'slug' | 'headline' | 'subheadline' | 'cta' | 'bullets';

const TYPE_LABELS: Record<ProjectType, { label: string; hint: string }> = {
  standalone: { label: 'Standalone', hint: 'A focused tool for one job' },
  marketplace: { label: 'Marketplace', hint: 'Connects two sides' },
  'free-tool-first': { label: 'Free tool first', hint: 'Free utility, paid upgrade' },
};

/**
 * Create / edit form for a factory project and its landing-page copy.
 * Validates inline on blur and submit; keeps entered values on server errors.
 */
@Component({
  selector: 'app-project-form',
  standalone: true,
  imports: [IconComponent, NicheScoreComponent],
  templateUrl: './project-form.component.html',
  styleUrl: './project-form.component.scss',
})
export class ProjectFormComponent implements OnInit {
  readonly mode = input<'create' | 'edit'>('create');
  readonly project = input<FactoryProject | null>(null);
  readonly ideas = input<StarredIdea[]>([]);
  readonly ideasLoading = input(false);
  readonly domain = input('');
  readonly busy = input(false);
  readonly serverError = input<string | null>(null);

  readonly save = output<CreateProjectRequest>();
  readonly cancelled = output<void>();

  readonly limits = LIMITS;
  readonly val = eventValue;
  readonly nicheScoreLabel = nicheScoreLabel;
  readonly types = PROJECT_TYPES.map((value) => ({ value, ...TYPE_LABELS[value] }));
  readonly formId = `pf-${Math.random().toString(36).slice(2, 8)}`;

  readonly ideaId = signal('');
  readonly name = signal('');
  readonly slug = signal('');
  readonly type = signal<ProjectType>('standalone');
  readonly headline = signal('');
  readonly subheadline = signal('');
  readonly bullets = signal<string[]>(['']);
  readonly ctaLabel = signal('');
  readonly touched = signal<Partial<Record<FieldKey, boolean>>>({});
  readonly submitted = signal(false);

  readonly pickedIdea = computed(() => this.ideas().find((i) => i._id === this.ideaId()) ?? null);
  readonly effectiveSlug = computed(() => this.slug().trim() || slugify(this.name()));
  readonly urlPreview = computed(() => {
    const slug = this.effectiveSlug() || 'your-slug';
    return `${slug}.${this.domain() || 'your-domain'}`;
  });

  readonly errors = computed<Partial<Record<FieldKey, string>>>(() => {
    const errors: Partial<Record<FieldKey, string>> = {};
    const name = this.name().trim();
    if (!name) errors.name = 'Give the project a name.';
    else if (name.length > LIMITS.name) errors.name = `Keep the name under ${LIMITS.name} characters.`;
    if (this.mode() === 'create') {
      const slug = this.slug().trim();
      if (slug && (!SLUG_PATTERN.test(slug) || slug.includes('--'))) {
        errors.slug = 'Use 3–40 lowercase letters, numbers or hyphens, starting and ending with a letter or number.';
      } else if (!slug && name && !SLUG_PATTERN.test(slugify(name))) {
        errors.slug = 'The name does not make a valid slug. Enter one (3–40 lowercase letters, numbers or hyphens).';
      }
    }
    if (this.headline().length > LIMITS.headline) errors.headline = `At most ${LIMITS.headline} characters.`;
    if (this.subheadline().length > LIMITS.subheadline)
      errors.subheadline = `At most ${LIMITS.subheadline} characters.`;
    if (this.ctaLabel().length > LIMITS.cta) errors.cta = `At most ${LIMITS.cta} characters.`;
    if (this.bullets().some((b) => b.length > LIMITS.bullet))
      errors.bullets = `Each bullet: at most ${LIMITS.bullet} characters.`;
    return errors;
  });

  ngOnInit(): void {
    const project = this.project();
    if (project) {
      this.name.set(project.name);
      this.type.set(project.type);
      this.headline.set(project.page?.headline ?? '');
      this.subheadline.set(project.page?.subheadline ?? '');
      this.bullets.set(project.page?.bullets?.length ? [...project.page.bullets] : ['']);
      this.ctaLabel.set(project.page?.ctaLabel ?? '');
    }
  }

  showError(field: FieldKey): string | null {
    if (!this.submitted() && !this.touched()[field]) return null;
    return this.errors()[field] ?? null;
  }

  touch(field: FieldKey): void {
    this.touched.update((t) => ({ ...t, [field]: true }));
  }

  errorId(field: FieldKey): string {
    return `${this.formId}-${field}-error`;
  }

  pickIdea(id: string): void {
    this.ideaId.set(id);
    const idea = this.ideas().find((i) => i._id === id);
    if (!idea) return;
    if (!this.name().trim()) this.name.set((idea.proposedMicroSaaS || idea.niche || '').slice(0, LIMITS.name));
    if (!this.headline().trim()) this.headline.set((idea.proposedMicroSaaS || '').slice(0, LIMITS.headline));
    if (!this.subheadline().trim()) this.subheadline.set((idea.problemSummary || '').slice(0, LIMITS.subheadline));
  }

  setBullet(index: number, value: string): void {
    this.bullets.update((list) => list.map((b, i) => (i === index ? value : b)));
  }

  addBullet(): void {
    if (this.bullets().length < LIMITS.bullets) this.bullets.update((list) => [...list, '']);
  }

  removeBullet(index: number): void {
    this.bullets.update((list) => (list.length > 1 ? list.filter((_, i) => i !== index) : ['']));
  }

  submit(): void {
    this.submitted.set(true);
    if (this.busy() || Object.keys(this.errors()).length > 0) return;

    const page: ProjectPage = {
      headline: this.headline().trim(),
      subheadline: this.subheadline().trim(),
      bullets: this.bullets()
        .map((b) => b.trim())
        .filter(Boolean)
        .slice(0, LIMITS.bullets),
      ctaLabel: this.ctaLabel().trim(),
    };
    const pageIsEmpty = !page.headline && !page.subheadline && !page.bullets.length && !page.ctaLabel;

    const body: CreateProjectRequest = { name: this.name().trim(), type: this.type() };
    // On create, an empty page lets the server draft copy from the linked idea.
    if (this.mode() === 'edit' || !pageIsEmpty) body.page = page;
    if (this.mode() === 'create') {
      if (this.ideaId()) body.ideaId = this.ideaId();
      if (this.slug().trim()) body.slug = this.slug().trim();
    }
    this.save.emit(body);
  }

  reset(): void {
    this.ideaId.set('');
    this.name.set('');
    this.slug.set('');
    this.type.set('standalone');
    this.headline.set('');
    this.subheadline.set('');
    this.bullets.set(['']);
    this.ctaLabel.set('');
    this.touched.set({});
    this.submitted.set(false);
  }
}

/** Reads the value of an input/select/textarea event target. */
export function eventValue(event: Event): string {
  return (event.target as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement).value;
}
