# 2-Minute Live Demo Script — Local SME Website Audit & Fix Agent

**Target Rubric:** Agent Capability (30%) · Usefulness (25%) · Grok Build (15%) · Creativity (15%) · Demo (15%)

---

### 0:00–0:20 — The Problem (Usefulness)
> "Local SMEs in Vienna and across DACH lose real walk-in customers and risk GDPR/Impressum warnings for two boring reasons: their website doesn't match their Google Maps listing, and they miss basic DACH & AI-search signals like `LocalBusiness` JSON-LD and clickable `tel:` links. Generic AI audit tools just paste a wall of text."

### 0:20–0:55 — Live 1-Click Agent Run (Agent Capability + Demo)
1. Open `http://localhost:3000`.
2. Click the **1-click preset** (e.g. **Café Sperl (1060 Wien)** or **mfjs.at**).
3. Point to the **Live Agent Step Trace** streaming via SSE:
   - Discovers & crawls up to 5 pages (Homepage + Impressum + Datenschutz + Kontakt) via Olostep/Apify with automatic fallback.
   - Cross-checks live Google Maps NAP & opening hours via Apify.
   - Runs the 4-category weighted DACH + Local SEO + Accessibility engine.
   - Calls **Grok** to prioritize fixes by business impact (traced in Langfuse).

### 0:55–1:30 — What Makes It Different (Creativity + DACH Focus)
1. Show the **Overall Score Ring** + **4 Weighted Category Bars** (DACH Legal 30%, Maps NAP 25%, Local SEO 25%, A11y/Speed 20%).
2. Scroll to the **Google Maps vs. Website NAP Consistency Table** — call out any green matches and red/amber mismatches (normalized phone, address, hours, domain).
3. Highlight DACH-specific checks: Impressum (§ 5 ECG / MedienG), Datenschutz (DSGVO), UID/ATU, and external Google Fonts IP-transfer risk.

### 1:30–2:00 — Copy-Ready Fixes & Deliverable (Usefulness + Close)
1. Click through **Copy-Ready Fix Tabs**:
   - `<head>` Local SEO & Open Graph snippet
   - Pre-filled `LocalBusiness` JSON-LD reconciled with Google Maps data
   - DACH Compliance Checklist
   - Mobile click-to-call `tel:` HTML block
2. Click **Copy Active Patch** and **Download Markdown Report** — ready to hand straight to an SME owner or agency.
> "From URL to verified DACH compliance check, Google Maps diff, and copy-ready code patches in under 10 seconds."
