# LokalCheck — Local Business Website Health & Fix Agent

Built for the **Grok Build Hackathon Vienna (Dec 18, 2026)** — Overall Track.

**LokalCheck** is a non-IT friendly AI agent that helps local DACH businesses (and web agencies/freelancers) **find weak local websites, audit them live against Google Maps & DACH compliance rules, and export ready-to-send Owner & Technician Reports**.

## Key Features

1. **Audit One Website (Owner-Friendly UI)**
   - Live streaming progress across 4 clear scores:
     - **Legal & Trust (Impressum & Privacy)** — 30%
     - **Google Maps Match** — 25%
     - **Found on Google & AI** — 25%
     - **Mobile & Ease of Use** — 20%
   - Plain-language issue summaries for non-IT business owners (with an optional toggle for technical wording).
2. **Dual Report Creator (Customer & Partner Ready)**
   - **Owner Report (Non-IT):** Printable HTML / Print-to-PDF + Markdown — health score, what's working vs. what's costing customers right now, Business Info Match table, "Do This First" list, and optional partner/agency contact footer.
   - **Technician Report (Web Developer):** Printable HTML / PDF + Markdown — crawled URLs, HTTP statuses, exact missing tags, NAP diff, DACH legal checklist, and copy-ready HTML / `LocalBusiness` JSON-LD fix patches.
3. **Find Local Leads Mode (City + Business Branch)**
   - Enter any city/district (e.g. `1020 Wien`) and branch (`Restaurants`, `Installateur / Plumbers`, `Hair Salons`, `Dentists`, `Auto Repair`, `Cafes`, or custom).
   - Discovers local businesses via **Apify Google Maps** (`APIFY_TOKEN`) or **Olostep Live Web Discovery** (`OLOSTEP_API_KEY`), with a curated Austrian demo pool fallback — and **audits every website live in parallel**.
   - Sorts **hottest prospects first** (lowest score at top) with 1-click **Open Full Audit & Reports** and **Cold Email & Call Script** drafts (Deutsch & English, draft-only).
4. **Built-In Debug Logging**
   - Timestamped server console logs + `GET /api/debug/logs` (last 50 sanitized entries, zero secrets) accessible directly from the UI.

## Quickstart

```bash
npm install
cp .env.example .env   # optional — works out of the box with built-in fallbacks
npm run build
npm start
# Open http://localhost:3000
```

## Environment Variables (`.env.example`)

| Variable | Purpose |
|---|---|
| `XAI_API_KEY` | Enables xAI Grok (`GROK_MODEL`, default `grok-3-mini`) for executive summary & prioritized fixes |
| `OLOSTEP_API_KEY` | Managed web crawler + live local business lead discovery |
| `APIFY_TOKEN` | Live Google Maps lookup & Google Maps lead discovery (`compass~crawler-google-places`) |
| `LANGFUSE_PUBLIC_KEY` / `LANGFUSE_SECRET_KEY` | Optional Langfuse tracing |
| `PORT` | Server port (default `3000`) |

## API Endpoints

- `GET /api/health` — Service & active provider status
- `GET /api/presets` — 1-click live demo presets
- `POST /api/audit` & `GET /api/audit/stream?url=...` — Single-site audit + Dual Reports
- `POST /api/reports/render` — Re-render Owner & Technician reports with custom partner contact footer
- `POST /api/leads/discover` & `GET /api/leads/stream?location=...&branch=...` — Local Lead Finder + parallel live audits
- `GET /api/debug/logs` — Last 50 sanitized server debug logs

## Disclaimer

DACH compliance checks are automated technical signal checks and do not constitute formal legal advice (*keine Rechtsberatung*).
