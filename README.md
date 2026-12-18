# SiteRadar — Local Website Intelligence & Fix Agent

Built for the **Grok Build Hackathon Vienna (Dec 18, 2026)** — Overall Track.

**SiteRadar** (*Website-Check & Kundenfinder für lokale Betriebe*) discovers local DACH businesses by town/postal code and branch, audits their websites live against **DACH legal compliance, Google Maps consistency, Local SEO / AI-search readiness, mobile usability, and passive outdated-software / known-CVE advisories (OSV.dev)**, and generates ready-to-send **Owner & Technician Reports** plus copy-ready code patches.

## Highlights

- **Modern SaaS UI (DE | EN):** Sticky navigation with inline SVG radar logo, executive KPI strips, clean 4-tab audit output (*Overview & Issues*, *Owner & Tech Reports*, *Code Fixes*, *Google Maps Match*), and persistent German/English toggle.
- **Location-Aware Lead Finder + Search Preferences:** 3-tier live discovery (Apify Google Maps -> Olostep Live Search -> Free OpenStreetMap Nominatim + Overpass) with 5 one-click predefined filter presets, radius (5–50 km), max score, phone filter, custom keywords, and DE/EN outreach scripts.
- **Passive Security & Known-CVE Advisory Check (OSV.dev):** Strictly passive, defensive inspection of already-crawled HTML assets and headers (like Google Lighthouse's vulnerable-libraries check — no probing, no fuzzing, no exploit payloads).
- **Dual Report Creator:** Printable PDF/HTML & Markdown reports for **Business Owners** (zero jargon + optional partner footer) and **Web Technicians** (HTTP telemetry, CVE/OSV advisories, NAP diff, copy-ready HTML & JSON-LD patches).
- **Persistent Sanitized Debug Logs:** Auto-written to `logs/siteradar.log` (gitignored, auto-redacted, 2 MB cap) with 1-click download via `GET /api/debug/logs/download`.

## Quickstart

```bash
npm install
cp .env.example .env   # optional — works out of the box via OpenStreetMap + direct fetch
npm run build
npm start
# Open http://localhost:3000
```

## API Endpoints

- `GET /api/health` — Service & active provider status (`siteradar`)
- `POST /api/audit` & `GET /api/audit/stream` — Live single-site audit, passive CVE advisories & Dual Reports
- `POST /api/reports/render` — Re-render Owner & Technician reports with custom partner footer & language
- `POST /api/leads/discover` & `GET /api/leads/stream` — Local Lead Finder with search preferences
- `GET /api/debug/logs` & `GET /api/debug/logs/download` — Sanitized debug logs JSON & downloadable `.log` file
