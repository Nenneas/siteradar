# Local SME Website Audit & Fix Agent (DACH + Google Maps Edition)

Built for the **Grok Build Hackathon Vienna (Dec 18, 2026)** — Overall Track.

An autonomous, live-streaming AI audit & fix agent tailored for **Austrian and DACH local SMEs**. It crawls up to 5 key pages, cross-checks the website's **NAP (Name, Address, Phone) & opening hours against Google Maps**, audits **DACH legal/trust signals** (Impressum, DSGVO/Datenschutz, UID/ATU, remote Google Fonts, trackers), evaluates **Local SEO & AI-Search readiness**, and generates **copy-ready HTML/JSON-LD fix patches** plus a downloadable Markdown report.

## Architecture

```
User / 1-Click Demo Preset
   │
   ▼
Express SSE Pipeline (/api/audit/stream)
   ├─ 1. Multi-Provider Crawler (src/crawler.ts)
   │     └─ Olostep → Apify → Direct fetch + cheerio fallback (max 5 pages)
   ├─ 2. Google Maps NAP Cross-Check (src/googleMaps.ts)
   │     └─ Apify Google Maps Actor → Manual UI override / Preset snapshot fallback
   ├─ 3. Weighted DACH + Local SME Auditor (src/auditor.ts)
   │     ├─ DACH Legal & Trust (30%)
   │     ├─ Google Maps vs. Website Consistency (25%)
   │     ├─ Local SEO & AI-Search Readiness (25%)
   │     └─ Accessibility & Speed Hints (20%)
   ├─ 4. Grok Fix Generator (src/fixer.ts)
   │     └─ xAI Grok API (grok-3-mini) + deterministic patch generator fallback
   └─ 5. Optional Langfuse Tracing (src/tracing.ts)
```

## Quickstart

```bash
npm install
cp .env.example .env   # optional — works out of the box with built-in fallbacks
npm run build
npm start
# Open http://localhost:3000
```

For hot-reload development:
```bash
npm run dev
```

## Environment Variables (`.env.example`)

All API keys are **optional** — the agent gracefully falls back so live demos never crash:

| Variable | Purpose |
|---|---|
| `XAI_API_KEY` | Enables xAI Grok (`GROK_MODEL`, default `grok-3-mini`) for executive summary & prioritized business-impact fixes |
| `OLOSTEP_API_KEY` | Primary managed web-scraping provider |
| `APIFY_TOKEN` | Live Google Maps lookup (`compass~crawler-google-places`) & secondary crawler |
| `LANGFUSE_PUBLIC_KEY` / `LANGFUSE_SECRET_KEY` | Lightweight Langfuse trace & span observability |
| `PORT` | Server port (default `3000`) |

## API Endpoints

- `GET /api/health` — Service & active provider status
- `GET /api/presets` — 1-click live demo presets
- `POST /api/audit` — Synchronous JSON audit & fix bundle
- `GET /api/audit/stream?url=...` — Real-time Server-Sent Events (SSE) step trace + full result

## Disclaimer

DACH compliance checks are automated technical signal checks and do not constitute formal legal advice (*keine Rechtsberatung*).
