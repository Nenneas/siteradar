# SiteRadar — Local Website Intelligence & Fix Agent

Built for the **Grok Build Hackathon Vienna (Dec 18, 2026)** — Overall Track.

**SiteRadar** (*Website-Check & Kundenfinder für lokale Betriebe*) discovers local DACH businesses by town/postal code and branch, audits their websites live against **DACH legal compliance, Google Maps consistency, Local SEO / AI-search readiness, mobile usability, and passive outdated-software / known-CVE advisories (OSV.dev)**, and generates ready-to-send **Owner & Technician Reports** plus copy-ready code patches.

## Highlights

- **Modern SaaS UI (DE | EN):** Sticky navigation with inline SVG radar logo, executive KPI strips, clean 4-tab audit output (*Overview & Issues*, *Owner & Tech Reports*, *Code Fixes*, *Google Maps Match*), and persistent German/English toggle.
- **Location-Aware Lead Finder + Search Preferences:** 3-tier live discovery (Apify Google Maps -> Olostep Live Search -> Free OpenStreetMap Nominatim + Overpass) with 5 one-click predefined filter presets, radius (5–50 km), max score, phone filter, custom keywords, and DE/EN outreach scripts.
- **Passive Security & Known-CVE Advisory Check (OSV.dev):** Strictly passive, defensive inspection of already-crawled HTML assets and headers (like Google Lighthouse's vulnerable-libraries check — no probing, no fuzzing, no exploit payloads).
- **Dual Report Creator:** Printable PDF/HTML & Markdown reports for **Business Owners** (zero jargon + optional partner footer) and **Web Technicians** (HTTP telemetry, CVE/OSV advisories, NAP diff, copy-ready HTML & JSON-LD patches).
- **Persistent Sanitized Debug Logs:** Auto-written to `logs/siteradar.log` (gitignored, auto-redacted, 2 MB cap) with 1-click download via `GET /api/debug/logs/download`.

- **SiteRadar Agent Chat:** Live step-by-step narration during every audit (SSE via `POST /api/audit/stream`), a summary plus 2–3 proactive next-step chips based on the real findings, and free-text follow-up questions via `POST /api/agent/chat` (Grok when `XAI_API_KEY` is set, otherwise a grounded DE/EN fallback).
- **History & Settings:** *Verlauf / History* stores the latest 30 audits and lead searches in `localStorage` as chat-style threads that reopen instantly; *Einstellungen / Settings* shows tool status (configured/missing only, never key values), saveable focus tags (Impressum, DSGVO, Mobile CTA, Google Maps NAP, CVEs, SEO) and a Demo Mode toggle.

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
- `POST /api/audit/stream` — Same audit with full JSON body, streaming `step`, `narration`, and final `result` (incl. `agentSummary`, `nextSteps`) events
- `POST /api/agent/chat` — Agent follow-up chat `{ message, lang, auditId?, auditContext? }` → `{ reply, suggestedActions, mode }`
- `GET /api/settings/status` — Tool status (configured/missing, optional `?verify=1` validity) and `GROK_MODEL`, never secret values
- `POST /api/reports/render` — Re-render Owner & Technician reports with custom partner footer & language
- `POST /api/leads/discover` & `GET /api/leads/stream` — Local Lead Finder with search preferences
- `GET /api/debug/logs` & `GET /api/debug/logs/download` — Sanitized debug logs JSON & downloadable `.log` file

## Chrome Extension (Side Panel)

1. SiteRadar-Backend starten: `npm start` (läuft auf `http://localhost:3000`).
2. In Chrome `chrome://extensions` öffnen und oben rechts den **Entwicklermodus** aktivieren.
3. **Entpackte Erweiterung laden** klicken und den Ordner `extension/` auswählen (z. B. `/workspaces/siteradar/extension`) — kein Build nötig, `extension/dist/` ist bereits kompiliert.
4. Auf das SiteRadar-Icon in der Toolbar klicken → das Side Panel öffnet sich, zeigt Titel + URL des aktiven Tabs und startet mit **„Diese Seite prüfen“** den Live-Audit.
5. Läuft das Backend woanders (Codespaces-URL `https://…app.github.dev` oder Render `https://…onrender.com`), die URL im Side Panel über das Zahnrad ⚙ als Backend-URL speichern. Entwickler: `cd extension && npm install && npm run build`.
