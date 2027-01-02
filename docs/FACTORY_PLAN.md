# Micro-SaaS Factory — Plan v2

Revised 2026-12-02 after the research in [reports/Micro SaaS factory growth playbook.md](../reports/Micro%20SaaS%20factory%20growth%20playbook.md).

**One-line strategy:** the factory's product is _calibrated decisions_, not landing pages. It kills ideas fast and cheaply, only says "build" when people commit money at a stated price, prefers B2B ideas that live where buyers already search (marketplaces, "alternative to X", the original pain thread), and concentrates effort on 2–4 earning products. SEO and AI-search visibility come later, only for products with traction.

---

## 1. Decisions already made

| Area                   | Decision                                                                                                                                                                                                                                                                                                    |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hosting                | Existing InterServer VM behind Cloudflare (free plan), wildcard `*.nanolinks.app`                                                                                                                                                                                                                           |
| Email                  | Resend, sending from one warmed `mail.` subdomain, idea name in the From display name                                                                                                                                                                                                                       |
| Approvals              | Founder approves: design, publish, noindex→index, public posts, broadcasts, submissions, any spend, kill/graduate decisions                                                                                                                                                                                 |
| Design input           | Reference URLs, free-text instructions, logo/screenshot uploads                                                                                                                                                                                                                                             |
| Validation v1          | Waitlist + qualifying survey + honest fake-door at **real** prices; real pre-orders only after legal review                                                                                                                                                                                                 |
| **New: indexing**      | Idea subdomains are **noindex by default**. Winners graduate to their own domain; losers are removed (410) within days of a kill                                                                                                                                                                            |
| **New: idea types**    | `standalone` · `marketplace` (Shopify, Atlassian/Jira, monday.com, Chrome, WordPress, MCP) · `free-tool-first`                                                                                                                                                                                              |
| **New: positioning**   | B2B by default. Pricing floor: entry $29–49/mo, main tier $79–149/mo, annual = 2 months free. Consumer ideas under $10/mo must justify a free distribution channel. The idea generator surfaces both B2B and paid consumer ideas (since 2026-12-29); consumer ideas must show people already spending money |
| **New: build trigger** | "Build" requires money or stated-price commitments — never signups alone                                                                                                                                                                                                                                    |
| **Studio domain**      | `nanolinks.app` (already owned). Ideas are validated on `<slug>.nanolinks.app`; admin on `admin.nanolinks.app`; email from `mail.nanolinks.app`. Check Google Safe Browsing + MXToolbox blacklists before go-live                                                                                           |
| **Graduation domains** | Bought only after Gate 1 "Build" (approval required): `.in` for India-focused products, `.com` (else `.app`/`.io`) for global ones. Never cheap promo TLDs (`.site`, `.online`, `.xyz`, `.top`) — abuse-flagged, low B2B trust, high renewals                                                               |

---

## 2. Project lifecycle (with gates)

```
Pain signals (existing radar)
   │
   ▼
Gate 0  SCORE ──── park ◄── no paid competitor or budget line; buyers would not pay;
   │        │               consumer < $10/mo without free channel; score < 60
   │        └── needs evidence ◄── < 5 pain posts / < 2 communities / nothing in 12 months / not fact-checked
   ▼
Brief + design inputs → 2 variants → [founder approves] → LIVE (noindex)
   │
   ▼
Gate 1  VALIDATE  (14–21 days or 300 targeted visitors; no verdict < 200)
   ├─ KILL     signup < 3% after 300 visitors, or 0 pricing clicks after 50 signups → 410 + archive
   ├─ ITERATE  3–8% signup, weak price intent → rewrite headline/offer, re-run ONCE, then kill
   └─ BUILD    ≥ 10% signup + ≥ 5 interviews with a next step + 5–10 stated-price commitments
   │
   ▼
Gate 2  PRE-SELL / MVP   first payment within 30 days of launch, or kill
   ▼
Gate 3  TRACTION (90 d)  double down at ≥ 15% MoM MRR, ≥ 30% next-month return, < 5% logo churn
   ▼
GRADUATE → own domain, indexable, SEO + AI visibility + retention kit
SUNSET   → flat MRR 3 months: maintain or sell; < $300 MRR at 6 months with no growth: sunset
Portfolio cap: max 2–4 products in active build/maintenance
```

**Gate 0 in practice** (`backend/services/nicheScoreService.js`): eight weighted checks give a 0–100 score with a suggestion of _pursue_, _needs evidence_ or _park_. Missing data is never counted as failure: unknown checks are left out of the score and listed as things to find out. "Weekend-cloneable" (AI buildability 9–10) costs points and shows a warning but does not park on its own, because it is an AI estimate. The suggestion never blocks creating a project; each project keeps a snapshot of its score. The idea generator cites at most 4 posts per idea, so _Find more evidence_ on a starred idea (`backend/services/evidenceSearchService.js`) collects the rest, up to 10: the AI writes search phrases in the customer's words, then judges each post found on Reddit, Hacker News and StackExchange. A post is saved only when the AI's quote is really in it and its thread is not already counted; the idea is then fact-checked again on everything collected. It reads only and never posts. Without Reddit API credentials (`REDDIT_CLIENT_ID`/`REDDIT_CLIENT_SECRET`) Reddit is read through the PullPush mirror, which often fails under load; the result then says how many searches were answered.

Every threshold is a starting heuristic; retune after the first 10–20 ideas using the factory's own logged data.

---

## 3. Architecture (unchanged shape, new responsibilities)

```
Cloudflare (wildcard DNS, SSL, cache, Turnstile)
  ├─ admin.nanolinks.app  → painpoint-backend :5000  (existing admin UI + API, passcode)
  └─ *.nanolinks.app      → factory-public    :5100  (pages, free tools, lead/survey/event APIs)
                     factory-worker            (MongoDB job queue: AI, email, scoring, verdicts, monitors)
                     MongoDB (shared)
External: Gemini · free search APIs (Reddit/HN/SE/GitHub) · Resend · later: Search Console, Bing WMT, MoR (Dodo/Paddle)
```

Public pages serve `X-Robots-Tag: noindex` + `<meta name="robots" content="noindex">` until a project passes the index gate. The studio root has a real founder/about page.

### Data model

| Collection       | Key fields                                                                                                                                                                                                                                                                                                             |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Project**      | ideaId, slug, type (standalone/marketplace/free-tool-first), status, gate, nicheScore{criteria…}, channelFit{platform, competitorCount, reviewCounts}, brief, styleProfile, pricing{plans}, indexable(bool), approvedVersionId, timebox{start, end}, verdict{decision, ci, reasons, decidedBy}, graduation{domain, at} |
| **PageVersion**  | projectId, version, spec(JSON), html, comments[], status                                                                                                                                                                                                                                                               |
| **Asset**        | projectId, type, path, colors                                                                                                                                                                                                                                                                                          |
| **Lead**         | projectId, email, consent{text, ip-hash, at, doubleOptInAt}, source/utm, isInternal, survey answers, fitScore, status                                                                                                                                                                                                  |
| **PricingClick** | projectId, leadId?, plan, price, at                                                                                                                                                                                                                                                                                    |
| **Interview**    | projectId, leadId, scheduledAt, notes, nextStep, commitment{type, amount}                                                                                                                                                                                                                                              |
| **Commitment**   | projectId, leadId, kind (stated-price / LOI / pilot / pre-order), price, at                                                                                                                                                                                                                                            |
| **Event**        | projectId, type, variant, utm, country, internal flag, ts (cookie-less, daily-hashed IP)                                                                                                                                                                                                                               |
| **Approval**     | projectId, kind, payload, status, approver, at                                                                                                                                                                                                                                                                         |
| **GrowthItem**   | projectId, kind (reply-draft, listing, launch-kit, email, seo-page), content, status                                                                                                                                                                                                                                   |
| **EmailHealth**  | day, sent, bounces, complaints, rate, throttle state                                                                                                                                                                                                                                                                   |

---

## 4. Phased roadmap

### Phase 0 — Foundations

- Domain + Cloudflare wildcard + Origin cert on nginx; `factory-public` and `factory-worker` PM2 apps; deploy script updates
- Models above (Phase 0 subset: Project, Lead, Event, Approval, Suppression, EmailHealth), built-in MongoDB job queue (`services/jobQueueService.js`; no Agenda dependency), Approval inbox. Setup runbook: [FACTORY_SETUP.md](FACTORY_SETUP.md)
- Public lead/event APIs: Turnstile, honeypot, rate limit, disposable-email filter, CORS
- **Noindex-by-default** headers and robots handling
- **UTM attribution + internal-traffic exclusion** (founder IP/cookie, `utm_source=friends`)
- **Deliverability plumbing:** SPF/DKIM/DMARC (`p=none` start), RFC 8058 one-click unsubscribe, postal-address footer, Resend bounce/complaint webhook → auto-suppression, warm-up throttle (≤150 day 1 → ≤2,000 day 7), complaint alarm 0.1% / hard stop 0.3%
- **Consent log** (GDPR proof; India DPDP duties from ~May 2027)

**Done when:** `test.nanolinks.app` serves a noindex page whose form records a double-opted-in lead with consent and UTM.

### Phase 1 — Decision engine + page factory

- **Niche scoring model** (Gate 0): B2B buyer, $50+ price ceiling, existing demand channel, clone resistance, expansion path, global sellability, independent pain-signal count, paid competitor. Shown on starred ideas; low scores suggest "park"
- **Idea type + marketplace channel-fit tagging** (platform, category competitor and review counts)
- Brief generator, design inputs, Style Profile, Page Spec JSON + block renderer
- **Voice-of-customer template:** headline from mined quotes, linked evidence, 3-bullet solution, **real price + founding offer**, one CTA, honest "not built yet" FAQ, no fake proof
- **Honest fake-door pricing:** click logged per plan/price → immediate transparent reveal → survey/interview
- Variant review loop → approve → publish (noindex)
- **Verdict engine:** signal ladder, 95% intervals, "not enough data" badge under 200 visitors, timebox countdown, kill/iterate/build recommendation for founder confirmation
- Factory board (kanban by gate)

**Done when:** a starred idea is scored, published, collects attributed signups and price clicks, and receives an automatic verdict recommendation at timebox end.

### Phase 2 — Stronger signals + borrowed distribution

- Post-signup **qualifying survey** + **interview scheduler** (Cal.com link, Mom Test script, "commitment obtained?" log)
- **Money-ask nudge:** at 20 confirmed signups, draft a stated-price commitment email to the top-fit 20 (approval required)
- **Warm-list sequences** (welcome, update every 1–2 weeks, founding offer, launch) + **decay alarm** at 4 weeks without an update, hard alarm at 8
- **Free-tool generator:** one signup-free, genuinely useful tool per idea (Show HN eligible)
- **Thread radar:** reuse existing search to find live "is there a tool for…" threads; attach subreddit rules; draft helpful-first replies for the founder to post manually
- **Listing + launch kits:** directories, marketplace listings, Show HN title + first comment, Product Hunt assets
- 2-variant A/B on headline/offer only (≥100 per arm, winner at ≥95% Beta-Binomial)

### Phase 3 — Graduation & operations

- **Graduate/retire flow:** own domain + 301s + sitemap, or 410 + removal
- **Technical SEO autopilot** (graduated only): sitemaps, canonicals, schema from real data (no fake ratings), Core Web Vitals budget (LCP ≤2.5s, INP ≤200ms, CLS ≤0.1), IndexNow, Search Console + Bing Webmaster, robots preset allowing OAI-SearchBot / Claude-SearchBot / PerplexityBot
- **Portfolio dashboard:** MRR, growth, ARPA, churn, next-month return, countries, founder hours, estimated exit value (SDE × 3–4), kill/double-down alerts, 2–4 product cap
- **Capped ad-test harness** (≤$5/day, 7–10 days, approval) and **B2B cold-email prep** (secondary domain, 14–21 day warm-up, ≤20–30/inbox/day, CASL/GDPR flags)
- **Refundable pre-order / paid pilot / LOI** flows via Dodo or Paddle — **only after legal review** of refund and delivery obligations

### Phase 4 — Growth on earning products

- **Data-first programmatic pages** (alternatives, vs, integrations) with fact-record, uniqueness (<70% similarity), demand and weekly cap (5–20/product) gates + human review queue
- **Search Console loop:** positions 8–30 improvement queue, 90-day zero-impression prune suggestions, policy-watch feed
- **AI-visibility tracker:** 10–30 buyer-intent prompts per product, ≥5 runs/prompt weekly across search-enabled APIs, mention rate with intervals, cost cap; AI-bot/referrer log; "cited third-party pages" outreach list
- **Retention kit:** dunning, cancel flow with pause, win-back at month 2–3, annual-upgrade prompts, PMF survey, review requests to real users
- **Build-to-sell hygiene:** separate repo, domain, MoR account, analytics per product; ops docs

### Phase 5 — App builder

- PRD from brief + survey + interviews + commitments
- Templates per idea type: standalone SaaS, Shopify app, Chrome extension, WordPress plugin, Atlassian Forge app, MCP server
- Coding agent builds in a per-product repo → deploy → beta invites to committed leads first

---

## 5. Guardrails (hard blocks in code, not settings)

Never automated:

- Posting/commenting/replying in any community; multiple accounts; vote solicitation
- LinkedIn automation or scraping
- Fake testimonials, reviews, logos, user counts, signup counters, statistics; review/rating schema without real reviews
- Hidden text or prompt injection aimed at LLMs; bot cloaking; self-ranked "best X" lists; cross-product keyword link networks
- Fake freshness; mass near-duplicate pages; indexing a page that has not passed the index gate
- Expired-domain purchases; third-party/affiliate content on the studio domain; Indexing API for normal pages
- Bulk cold email from the studio sending domain; emailing Canadian recipients without consent basis
- Charging real money before legal review

Safe to automate fully: pain mining, thread monitoring, all drafting, listing assets, free-tool scaffolding, technical SEO, schema from real data, analytics/UTMs, consent logging, suppression, warm-up throttling, queuing opted-in nurture, review requests to real users, Search Console/Bing pulls, AI-visibility runs, alerting.

---

## 6. Expectation setting (shown in the UI)

- SEO: 6–12+ months; ~2–6% of new pages reach the top 10 within a year
- Marketplaces: 6–12 months before meaningful revenue; age and review count drive results
- Launch sites: median Product Hunt-style launch ≈ 3 upvotes; Show HN median ≈ 2 points
- Waitlists: ~20% convert if access comes within a month, <10% after 3 months
