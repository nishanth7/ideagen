# Frontend rules (Angular 19 admin app)

**Before any UI work, read [docs/UI_STANDARDS.md](../docs/UI_STANDARDS.md).** It defines tokens, primitives, page anatomy, states, accessibility and the factory UI patterns.

## Architecture

- Standalone components only; no NgModules.
- **Routed pages** live in `src/app/pages/<name>.page.ts`, class `<Name>Page`, inline template, registered in `app.routes.ts` with `loadComponent`, a `title` (`<Page> · PainPoint Radar`) and `data: { title, subtitle }`. Add sidebar entries to `NAV_GROUPS`.
- **Reusable components** live in `src/app/components/<name>/` with separate `.ts/.html/.scss` when the template exceeds ~40 lines; selector prefix `app-`.
- **State:** Angular signals (`signal`, `computed`, `effect`). Cross-page state goes in a store service (`WorkspaceStore` pattern); pages read it via `inject()`. No new RxJS state subjects — RxJS only for HTTP.
- **HTTP:** only in services (`src/app/services/*.service.ts`), typed with interfaces from `src/app/models/`. Components never call `HttpClient` directly.
- Templates use built-in control flow (`@if`, `@for` with `track`, `@switch`) — never `*ngIf`/`*ngFor`.
- Use `inject()` instead of constructor injection in new code. Mark inputs with `input()`/`input.required()` in new components.

## Styling

- Use the design-system primitives in `src/styles.scss` (`.page`, `.card`, `.btn-*`, `.field`, `.input`, `.segmented`, `.chip`, `.badge`, `.kpi`, `.list`, `.empty`, `.steps`, …) before writing new CSS.
- Colors, radii, shadows and spacing come from CSS custom properties only — **no hex/rgb literals in component styles** (dark mode depends on it).
- Icons only via `<app-icon name="…" />`; add new paths to `components/icon/icon.component.ts` on the 24px stroke grid.
- Component SCSS is for layout specific to that component; anything reused twice moves to `styles.scss` or `styles/_components.scss`.

## Verification

- `npm run check` (lint incl. accessibility rules + format + production build) must pass.
- For visible changes: open the page in the browser preview and check desktop, 375px width, and dark mode; confirm no console errors.
