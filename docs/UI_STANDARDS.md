# UI Standards

Applies to the Angular admin app (`frontend/`) and, in section 10, to the **public pages the factory generates**. The design system already lives in `frontend/src/styles.scss` (tokens + primitives) and `frontend/src/styles/_components.scss` (idea tables/cards). This document is the contract for using and extending it.

## 1. Principles

1. **Clarity over decoration.** Calm surfaces, one accent color, information first. The app is a decision tool: every screen should answer "what needs my attention, and what do I do next?"
2. **Reuse before you create.** Use an existing primitive; extend it only when two or more screens need the variation.
3. **Every state is designed.** Loading, empty, error, partial data, and success are part of the feature, not afterthoughts.
4. **Honest by default.** Show sources, confidence and "not enough data" instead of confident-looking numbers. Never display fabricated or placeholder metrics as real.
5. **Accessible and responsive from the first commit.** Keyboard, screen reader, 375px width and dark mode are acceptance criteria.

## 2. Design tokens

Use CSS custom properties only. **No hex/rgb literals in component styles** — they break dark mode (`[data-theme='dark']` overrides every token).

| Group     | Tokens                                                                                                         | Use                                                 |
| --------- | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Surfaces  | `--bg-app`, `--bg-card`, `--bg-subtle`, `--bg-input`                                                           | Page, cards, hover/inset areas, inputs              |
| Borders   | `--border-subtle`, `--border-strong`                                                                           | Dividers / card edges; hover + focus-adjacent edges |
| Text      | `--text-primary`, `--text-secondary`                                                                           | Body/headings; labels, hints, metadata              |
| Accent    | `--accent-blue`, `--accent-blue-hover`, `--accent-blue-soft`, `--accent-blue-ring`                             | Primary actions, links, selection, focus rings      |
| Status    | `--success-text`, `--score-high-bg/text`; `--warning-text/bg`; `--danger-text/bg`; `--accent-blue-soft` (info) | Semantic state only — never decoration              |
| Score     | `--score-high-*`, `--score-mid-*`, `--score-low-*`                                                             | Idea/validation scores                              |
| Star      | `--star-active`, `--star-bg`                                                                                   | Starred items only                                  |
| Radius    | `--radius-control` (10px), `--radius-card` (14px), `--radius-modal` (18px), `--radius-pill`                    | Controls, cards, dialogs, chips/badges              |
| Elevation | `--shadow-card`, `--shadow-card-hover`                                                                         | Cards at rest / interactive hover                   |
| Spacing   | `--space-1` … `--space-10` (4px grid: 4, 8, 12, 16, 20, 24, 32, 40)                                            | Gaps, padding, margins in new code                  |
| Motion    | `--transition-oneui` (0.2s ease)                                                                               | Hover/press/expand transitions                      |

**Typography:** Inter / system stack, base 15px (14.5px under 640px). Use `rem` for type. Weights: 400 body, 600 labels/buttons, 700 headings and numbers. Use sentence case for all headings, buttons and labels.

**Adding a token:** add it to both `:root` and `[data-theme='dark']` in `styles.scss`, document it in the table above, and check contrast in both themes (WCAG AA: 4.5:1 for text, 3:1 for UI boundaries).

## 3. Primitives (use these first)

| Need                    | Use                                                                                                                                                                                           |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Page wrapper            | `.page` (vertical stack with standard gap); two columns: `.page-grid` (main + side) or `.page-grid-even`                                                                                      |
| Container               | `.card` → `.card-header` (title + actions), `.card-content`, `.card-actions`                                                                                                                  |
| Section title           | `.section-head` (title + optional action on the right)                                                                                                                                        |
| Toolbar / filters       | `.toolbar` + `.toolbar-spacer`; search with `.input-icon`                                                                                                                                     |
| Buttons                 | `.btn` + one of `.btn-primary` / `.btn-outline` / `.btn-ghost` / `.btn-danger` / `.btn-danger-soft`; sizes `.btn-sm` / `.btn-lg`; `.btn-block`; icon-only `.icon-btn` (requires `aria-label`) |
| Single choice among 2–5 | `.segmented` (with `role="group"` + `aria-label`); larger choices with descriptions: `.option-tiles` / `.option-tile`                                                                         |
| Form field              | `<label class="field">` → `.field-label`, control (`.input`), `.field-hint`; toggle: `.switch`                                                                                                |
| Tags                    | `.chip` (filterable/clickable, `.positive` `.negative` `.accent`), `.badge` (status: `.success` `.info` `.warn` `.danger`), `.dot`                                                            |
| Metrics                 | `.kpi-grid` → `.kpi` (`.kpi-top`, `.kpi-icon`, `.kpi-value`, `.kpi-sub`)                                                                                                                      |
| Lists                   | `.list` → `.list-item` (`.list-main`); key/value pairs `.kv`                                                                                                                                  |
| Progress                | `.progress`; multi-step flows `.steps` / `.step`                                                                                                                                              |
| Empty state             | `.empty` (+ `.empty-icon`, short title, one-line explanation, one action)                                                                                                                     |
| Icons                   | `<app-icon name="…" [size]="16–20" />` only; stroke icons on a 24px grid in `icon.component.ts`                                                                                               |
| Notifications           | `ws.notify(text, 'success'                                                                                                                                                                    | 'error' | …)`toast; never`alert()` |
| Destructive confirm     | Modal pattern in `app.component.html` (`.modal-backdrop` > `.modal[role=dialog][aria-modal]`)                                                                                                 |

## 4. Page anatomy

- Every routed page is registered in `app.routes.ts` with `title: '<Page> · PainPoint Radar'` and `data: { title, subtitle }`. The shell renders the header from `data`, so pages don't render their own `<h1>`.
- The order of content on a page:
  1. Status and the most important call to action, such as a KPI row or an alert for pending approvals.
  2. The primary work area: a list, table or board.
  3. Secondary detail in the side column of `.page-grid`.
- **At most one primary button per view region.** Other actions use outline or ghost buttons, or go in a "more" menu.
- Lists over ~20 items paginate or virtualize; tables get a card fallback below 640px (see `idea-collection`).
- Navigation: add to `NAV_GROUPS` under the right group. The factory gets its own group (`Factory`: Board, Approvals, Leads, Portfolio).

## 5. States (required for every data view)

| State                    | Pattern                                                                                                                      |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| Loading (first load)     | Skeletons that match the final layout (`idea-skeleton` style). No spinner-only screens for content areas.                    |
| Loading (action)         | Button shows progress text ("Publishing…") and is `disabled`; keep the layout stable.                                        |
| Empty                    | `.empty` with why it's empty + the one action that fills it ("Star an idea to start a project").                             |
| Error                    | Inline message with `role="alert"` near the failed area + retry action; toast for background failures. Never a blank screen. |
| Partial / low confidence | Show the value with its basis ("12 signups · 140 visitors") and a `.badge.warn` "Not enough data" when below thresholds.     |
| Success                  | Toast for completed actions; update the view optimistically only when the action is reversible.                              |

## 6. Forms and actions

- Every control has a visible label (`.field-label`) or `aria-label`; placeholders are examples, not labels.
- Validate on blur/submit; show the error under the field (`.field-hint` styled as error, `role="alert"`), and keep entered values.
- Buttons always have `type` (`button` | `submit`). Disable submit while pending; prevent double submit.
- Destructive or outward-facing actions (delete, publish, send broadcast, index a page, spend) use a confirm modal that **states the consequence** ("Publishes slug.studio.com publicly. Search engines stay blocked until you index it.").
- Inputs on mobile use 16px font (already enforced under 640px) to avoid iOS zoom.

## 7. Accessibility checklist

- Keyboard: every interactive element is reachable and operable; visible `:focus-visible` ring (global); `Esc` closes dialogs; focus moves into a dialog on open and returns to the trigger on close.
- Semantics: use `<button>` for actions and `<a routerLink>` for navigation, never clickable `div`s. Lint (`templateAccessibility`) enforces most of this.
- Images and icons: decorative icons are `aria-hidden`; icon-only buttons need `aria-label`.
- Color is never the only signal: badges carry text, charts carry labels.
- Contrast AA in both themes; target size ≥ 32px (≥ 40px for primary touch targets).
- Live updates (job progress, toasts) use `aria-live="polite"`.

## 8. Responsive and theming

- Breakpoints in use: **1200px** (`.page-grid` collapses), **900px** (KPI grid → 2 columns), **640px** (mobile spacing, scrollable segmented controls). Reuse these; don't invent new ones.
- Test at 1440px, 768px and **375px**. No horizontal page scroll; wide tables scroll inside their card.
- Dark mode is driven by `ThemeService` setting `data-theme`. Check every new screen in both themes.

## 9. Factory UI patterns

These are the building blocks for the factory screens (`docs/FACTORY_PLAN.md`). Build them as shared components under `src/app/components/factory/` once two screens need them.

**Gate and status badges.** Use a single mapping everywhere.

| Status                           | Badge              |
| -------------------------------- | ------------------ |
| `draft`, `scoring`, `park`, `parked` | `.badge` (neutral) |
| `in_review`, `awaiting_approval`, `needs_evidence` | `.badge.warn` |
| `live` (noindex), `validating`   | `.badge.info`      |
| `pursue`, `build`, `graduated`, `winner` | `.badge.success` |
| `killed`, `sunset`, `failed`     | `.badge.danger`    |

**Approval card** (Approval inbox). It shows:

- what will happen and where, e.g. "Publish to slug.studio.com";
- who it affects, e.g. "Sends to 214 confirmed leads";
- the evidence or preview link;
- two actions: **Approve** (primary) and **Reject** (outline), plus an optional note.

The card never offers bulk approval for public posts, broadcasts or spend.

**Verdict panel** (per project). It contains:

- the timebox countdown;
- a signal ladder: visitors → signups → confirmed → pricing clicks → interviews → commitments, each with its count and rate;
- 95% intervals shown as a range, e.g. "6.1–11.8%";
- a "Not enough data" badge under 200 targeted visitors;
- the recommendation (Kill / Iterate / Build) with plain-language reasons.

The founder confirms the verdict. The UI never auto-applies it.

**Factory board.** Kanban columns by gate: Scored, In review, Live, Verdict, Pre-sell, Building, Graduated. Each card shows the name, idea type chip, niche score, days left in the timebox and one key metric. Drag-and-drop is not required; use explicit actions.

**Evidence display.** Quotes in blockquote style with source domain and date. Every factual claim links to its source. Unverified items get `.badge.warn` "Unverified".

**Guardrail messaging.** When the UI refuses an action because of a guardrail, show the rule and the allowed alternative, e.g. "Posting to Reddit is manual: copy the draft and open the thread". Never hide the reason.

**Numbers.** Use thousands separators, percentages with one decimal below 10%, and currency with its code. Show relative times ("3 days ago") with the absolute date in the tooltip.

## 10. Generated landing pages (public, factory output)

The renderer must enforce these rules. The page spec cannot override them.

- **Performance budget:**
  - LCP ≤ 2.5s, INP ≤ 200ms, CLS ≤ 0.1;
  - total page weight ≤ 300 KB before images;
  - no client framework; at most one small inline script for the form and the beacon;
  - system or self-hosted fonts only.
- **Structure:** one H1 and one primary CTA. Sections come from the block library (hero, problem with real quotes, solution, how it works, pricing with real prices, FAQ, form). Use semantic landmarks (`header`, `main`, `footer`).
- **Accessibility:**
  - same AA rules as the admin app;
  - labelled form fields;
  - errors announced to screen readers;
  - honours `prefers-reduced-motion`;
  - language attribute set.
- **Honesty:**
  - no fake testimonials, logos, counters, ratings or "X people joined";
  - the FAQ states the product isn't built yet;
  - fake-door pricing reveals itself immediately after the click.
- **Privacy and compliance:**
  - consent text next to the email field, linked to the privacy policy and terms;
  - double opt-in;
  - cookie-less analytics, so no cookie banner;
  - footer has an unsubscribe and contact address.
- **Indexing:** `noindex` meta tag and `X-Robots-Tag` header until the index gate passes. No review or rating schema.
- **Theming:** design tokens generated from the Style Profile, with contrast checked automatically. Fall back to the neutral default theme if a palette fails AA.

## 11. Definition of done for UI work

- [ ] Uses existing primitives and tokens; no new hex/rgb literals
- [ ] Loading, empty, error and low-data states implemented
- [ ] Keyboard and screen-reader pass; `npm run lint` (incl. accessibility rules) clean
- [ ] Checked at desktop, 375px and dark mode in the browser preview; no console errors
- [ ] Copy in sentence case; numbers formatted; no fabricated data
- [ ] `npm run check` passes
