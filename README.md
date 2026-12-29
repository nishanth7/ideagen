# PainPoint Radar

A full-stack MEAN (MongoDB, Express.js, Angular, Node.js) MVP that searches the internet for real user frustrations via the **Tavily Search API**, extracts validated Micro-SaaS opportunities using **Google Gemini (`gemini-3.8-flash`)** structured outputs, and presents them in a **Samsung One UI**-inspired interface with Light & OLED Dark modes.

## Project Structure

```text
ideagen/
├── backend/                  # Node.js + Express + Mongoose + Tavily + Gemini API
│   ├── models/Idea.js
│   ├── routes/ideas.js
│   ├── services/
│   │   ├── geminiService.js
│   │   └── tavilyService.js
│   ├── .env.example
│   ├── package.json
│   └── server.js
├── frontend/                 # Standalone Angular 19 (TypeScript + SCSS, One UI)
│   └── src/app/
│       ├── components/
│       │   ├── idea-card/
│       │   └── idea-skeleton/
│       ├── models/idea.model.ts
│       ├── services/
│       │   ├── idea.service.ts
│       │   └── theme.service.ts
│       └── app.component.*
└── README.md
```

## Prerequisites

- **Node.js** `20+` and **npm**
- **MongoDB** running locally (`mongodb://127.0.0.1:27017/painpoint-radar`) or a MongoDB Atlas connection string
- **Tavily API Key** ([tavily.com](https://tavily.com))
- **Google Gemini API Key** ([aistudio.google.com](https://aistudio.google.com))

## 1. Run the Backend (`/backend`)

```bash
cd backend
npm install
```

Create a `.env` file from `.env.example` and fill in your credentials:

```bash
# macOS / Linux
cp .env.example .env

# Windows PowerShell
Copy-Item .env.example .env
```

Update `backend/.env`:

```env
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/painpoint-radar
TAVILY_API_KEY=your_tavily_api_key_here
GEMINI_API_KEY=your_gemini_api_key_here
AI_PROVIDER=auto
GEMINI_MODEL=gemini-3.8-flash
```

### Optional: Using Antigravity CLI (`agy`) as AI Provider

If the Gemini API key hits quota/deprecation limits (or you prefer local CLI auth), you can use the **Antigravity CLI (`agy`)** as a fallback (`AI_PROVIDER=auto`) or primary provider (`AI_PROVIDER=antigravity-cli`, or select **Antigravity CLI (`agy`)** in the UI):

```powershell
# Install Antigravity CLI on Windows PowerShell
irm https://antigravity.google/cli/install.ps1 | iex

# Sign in once interactively
agy
```

If `agy` is installed outside `PATH`, set `AGY_CLI_PATH` in `backend/.env`.

Start the Express API server:

```bash
npm run dev
```

Or run without file watching:

```bash
npm start
```

The backend API will run at `http://localhost:5000`.

## 2. Run the Frontend (`/frontend`)

In a second terminal:

```bash
cd frontend
npm install
npm start
```

Open `http://localhost:4300` in your browser (port `4300` is configured in `frontend/angular.json` to avoid Windows Hyper-V/WinNAT excluded port ranges around `4200`).

## 3. Running on a Remote VM (e.g., InterServer / Ubuntu VPS)

The Angular dev server binds `0.0.0.0:4300` and proxies `/api` directly to the backend on `127.0.0.1:5000` (so you only need one public port open).

1. **Open the firewall port on your VM**:
   ```bash
   sudo ufw allow 4300/tcp   # for dev mode (ng serve)
   # OR for single-port production mode:
   sudo ufw allow 5000/tcp
   ```
   *(If your VPS provider also has a cloud firewall panel, allow inbound TCP `4300` or `5000` there too.)*

2. **Recommended Single-Port Production Mode on a VM**:
   ```bash
   cd frontend && npm install && npm run build
   cd ../backend && npm install && npm start
   ```
   Express serves both the API and the built Angular app on `http://<YOUR_VM_IP>:5000`.

### Optional Security Gate for Public VMs

Set `APP_PASSCODE` in `backend/.env` to protect your `/api` endpoints, Auto-Radar controls, and vault behind a One UI passcode unlock screen. Leave it unset for open local development.

When `APP_PASSCODE` is set, also set a random `AUTH_SECRET` (otherwise logins reset on every restart). Failed logins are rate-limited per IP (8 per 15 minutes), and the server-status stream uses short-lived stream-only tokens instead of putting your login token in the URL.

## How Results Are Kept Reliable

Every scan (manual or Auto-Radar) runs the same pipeline:

1. **Search** — Reddit, Hacker News, StackExchange, GitHub Issues, App Store 1–3★ reviews and WordPress plugin gaps (plus Tavily if selected). Results must mention the niche, must be newer than `SEARCH_MAX_AGE_DAYS` (default 2 years), and carry their post date and upvote/reply counts. Each source's success or failure is reported back to the UI.
2. **Extract** — one shared prompt for Gemini and the Antigravity CLI. Ideas must cite URLs copied from the evidence; ideas whose citations don't exist are dropped (no fallback citations), and "existing tools" must be named in the evidence.
3. **Score** — the 50-point total is 60% the AI's own scores, 20% a measured **evidence score** (number of independent sources, platforms, engagement, recency, complaint language) and 20% a **market reach score** (how many businesses or consumers share the problem, how many communities raised it, and whether people already pay). Ideas for a small audience, or with no sign that anyone pays, are dropped. Consumer ideas must show money being spent, and need a free way to reach buyers when priced under $10/month. The **Broad market** view only lists ideas that passed step 5, so Auto-Radar's Without AI results appear under **All ideas** only.
4. **Filter** — quality gate (solo buildability and total score), word-overlap dedupe against the last 300 ideas, then **semantic dedupe** with Gemini embeddings against the whole vault.
5. **Verify** — a second AI pass checks each idea against its quoted evidence and drops unsupported ones (`VERIFY_IDEAS=false` to disable).

Competitor research only keeps products that appear in live search results or whose homepage responds; the card shows which check each product passed.

All AI and search calls have timeouts and retry on rate limits/5xx; Auto-Radar cycles are capped by `AUTO_RADAR_MAX_RUN_MS`. See `backend/.env.example` for every setting.

### Tests and quality evaluation

```bash
cd backend
npm test                                   # unit tests (no network, no database)
npm run eval -- export --all --min 10      # turn stored search results into fixtures
npm run eval -- run                        # re-run extraction + verification on fixtures, print metrics
```

`eval run` never writes to MongoDB. It reports citation validity, verification pass rate, average evidence score and token use, and saves a JSON report to `backend/eval/reports/` so you can compare prompt or model changes.

## Self-Learning From Your Actions

The app learns your taste from what you do, with no settings to fill in:

| Action | What it teaches |
| --- | --- |
| **Star** an idea (the Starred vault is your shortlist) | Strong "more like this" for its market, scores and topic |
| **Delete** an idea, optionally with a one-tap reason | "Less like this". The idea is never generated again. Reasons tune the rules: *Not my market* avoids that market, *Too complex* raises the solo-buildability bar, *Weak evidence* raises the evidence bar, and so on |
| **Custom scans** | Interest in that niche (shown under "Your recent searches") |
| Opening details, clicking sources, running competitor research | Small interest signals |
| One-liner stars and deletes | Market interest |

How it is used:

- **For You sort**: each idea gets a 0–100 **Fit** score from embedding similarity to your starred vs deleted ideas, your market affinity and the score dimensions you favour. Hover the badge for the reasons. It switches on after 3 stars or explicit deletes.
- **Generation**: every scan, Auto-Radar run and one-liner prompt includes your liked and deleted examples and the learned rules.
- **Filtering**: new ideas that closely match anything you deleted are dropped ("similar to ideas you deleted" in the scan summary). Repeated *Too complex* or *Weak evidence* reasons tighten the quality gate.
- **Auto-Radar**: picks industries weighted toward markets you like, skips markets you reject, and keeps 25% exploration.
- Signals fade with a 90-day half-life. Bulk clean-ups ("Clear Unstarred", purge low score) only prevent regeneration and do not count as dislikes.

The **What the app learned** panel shows the profile and has *Recompute fit* and *Reset learning* buttons. Reset clears the action log and turns deletions into regeneration-only memory; your stars stay.

## 4. Automatic Pull, `npm install`, & Restart on Every GitHub Push

Every push to `main` can automatically run `git pull`, `npm install` (backend + frontend), `npm run build`, and restart `painpoint-backend` (which serves both `/api` and the built Angular frontend on port `5000`) via **PM2**.

### One-Time VM Setup (PM2)

```bash
npm install -g pm2
cd /path/to/ideagen   # e.g. /root/ideagen
bash deploy/deploy.sh
pm2 startup           # run the printed command so PM2 survives reboots
```

### Option A: GitHub Actions Auto-Deploy (Recommended)

Workflow file: `.github/workflows/deploy.yml`.

Add these **Repository Secrets** in GitHub (**Settings -> Secrets and variables -> Actions**):
- `VM_HOST`: `162.35.28.139`
- `VM_USER`: your SSH user (e.g. `root` or `ubuntu`)
- `VM_SSH_KEY`: your private SSH key for that VM user
- `VM_PORT`: `22` *(optional)*
- `APP_DIR`: path to your cloned repo on the VM, e.g. `/root/ideagen` *(optional, defaults to `/root/ideagen`)*

### Option B: Direct GitHub Webhook on the VM (No SSH Secret Needed)

Run the standalone HMAC-verified webhook listener (`deploy/webhook.js`):

```bash
sudo ufw allow 9000/tcp
WEBHOOK_SECRET="choose-a-strong-secret" APP_DIR="/root/ideagen" pm2 start deploy/webhook.js --name painpoint-webhook
pm2 save
```

Then in GitHub (**Settings -> Webhooks -> Add webhook**):
- **Payload URL**: `http://162.35.28.139:9000/webhook`
- **Content type**: `application/json`
- **Secret**: the same `WEBHOOK_SECRET`
- **Events**: Just the `push` event

> **Windows PowerShell tip:** If `ng` is blocked by execution policy, `npm start` works directly, or run `cmd /c "ng serve"`.

## API Endpoints

- `POST /api/research/stream` — Streams real-time scan progress via SSE (`preparing`, `searching`, `analyzing`, `saving`, `complete`) with client-side abort (`Stop Scan`), Tavily credit counts, and Gemini token metrics.
- `POST /api/research` — Body `{ "niche": "Embedded / IoT" }`. Runs the full search → extract → filter → verify pipeline, saves the surviving ideas to MongoDB, and returns them with `scanUsage`, `sourceStatus`, `filterStats` and `warnings`.
- `POST /api/auth/stream-token` — Returns a 10-minute token accepted only by `GET …/stream` endpoints (for `EventSource`).
- `GET /api/usage` — Returns cumulative tracked Tavily credits and Gemini tokens plus live Tavily account credit usage (`GET https://api.tavily.com/usage`).
- `GET /api/ideas` — Returns saved ideas sorted newest-first. Supports optional query parameters `?niche=...`, `?bookmarked=true` and `?sort=newest|score|forYou`.
- `PATCH /api/ideas/:id/bookmark` — Toggles `isBookmarked` on an idea (recorded as a preference signal).
- `DELETE /api/ideas/:id?reason=too_complex|not_my_market|already_solved|weak_evidence|too_small|duplicate` — Deletes an idea, remembers it so it is not regenerated, and learns from the optional reason.
- `POST /api/feedback` — Body `{ "type": "details_open" | "source_click", "ideaId": "...", "url": "..." }`. Records a light interest signal.
- `GET /api/preferences` — Returns the learned preference profile.
- `POST /api/preferences/recompute` — Rebuilds the profile and every idea's personal fit.
- `DELETE /api/preferences` — Resets learning (stars are kept).
- `GET /api/tavily-results` — Returns saved raw Tavily search results sorted newest-first (supports `?niche=...`).
- `DELETE /api/tavily-results/:id` — Deletes a saved Tavily search result.
- `GET /api/one-liners` & `POST /api/one-liners/generate` — Lists and AI-synthesizes crisp single-line Micro-SaaS ideas distilled from all generated vault ideas.
- `GET /api/auto-radar` — Returns Auto-Radar autonomous scheduler config and live status.
- `PATCH /api/auto-radar` — Toggles `enabled`, or updates `intervalMinutes`, `niches` watchlist, and `provider`.
- `POST /api/auto-radar/run-now` — Immediately triggers the next Auto-Radar watchlist niche.
- `GET /api/health` — Returns API and MongoDB connection status.
- **Search Engines**: Defaults to **Free Web Radar (`0 credits`)** using public JSON APIs (Reddit via PullPush, Hacker News Algolia, GitHub Issues, StackExchange), with optional **Tavily Search API** support.
- **Auto-Radar Mode**: Flip the One UI toggle switch to scan your customizable niche watchlist automatically using zero-credit Free Web Radar + your chosen AI provider.
