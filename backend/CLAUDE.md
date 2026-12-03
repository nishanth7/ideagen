# Backend rules (Express + Mongoose, ESM)

## Layout

- `server.js` — app wiring, CORS, auth endpoints, static frontend in production. Keep it thin.
- `routes/` — HTTP only: parse and validate input, call services, map errors to status codes. No business logic or model prompts here.
- `services/` — all logic. One concern per file (`<domain>Service.js`). Pure helpers are exported so they can be unit tested.
- `models/` — Mongoose schemas. One model per file, named export (`export const Idea = ...`).
- `schemas/` — JSON schemas for every LLM structured output.
- `test/` — `node:test` + `node:assert/strict`, file per service (`<name>.test.js`).

## Conventions

- ES modules with explicit `.js` extensions in imports. Named exports, no default exports.
- `async/await` everywhere; wrap external calls (`fetch`, AI providers) with timeouts and `withRetry` from `services/webFetchUtils.js`.
- Validate request input at the route: check `mongoose.isValidObjectId`, clamp numbers, whitelist enum strings. Respond `400 { error }` for bad input, `404 { error }` for missing docs, and let the global error handler produce 500s.
- Error responses are always `{ error: string }` with a human-readable message; never leak stack traces or secrets.
- Config comes from `process.env` with a safe default, read through a small getter in the owning service; document every new variable in `.env.example`.
- Mongoose: define indexes for every query pattern you add (`schema.index(...)`), use `.lean()` for read-only queries, project only needed fields, and paginate lists (`page`, `limit` with a max).
- Long-running or scheduled work (factory generation, emails, monitors) belongs in background jobs (`enqueueJob` from `services/jobQueueService.js`, run by `worker.js` as `factory-worker`), never in a request handler. Job handlers must be idempotent (at-least-once delivery).
- Logging: `console.log`/`console.error` with a `[Area]` prefix; no personal data or keys in logs.

## Testing

- Every new service function with branching logic (scoring, verdict gates, parsing, normalization, dedupe) gets tests.
- Tests must not hit the network, real AI providers, or MongoDB — pass data in, or stub dependencies via function parameters.
- Run `npm test` for speed while iterating; run `npm run check` before calling work done.

## Adding a factory feature (checklist)

1. Model in `models/` with indexes → 2. service with pure, tested core → 3. route with validation → 4. `.env.example` entry if configurable → 5. guardrails from the root `CLAUDE.md` enforced in the service, not the UI → 6. `npm run check`.
