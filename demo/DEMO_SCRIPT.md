# 2-Minute Live Demo Script — LokalCheck

**Target Rubric:** Agent Capability (30%) · Usefulness (25%) · Grok Build (15%) · Creativity (15%) · Demo (15%)

---

### 0:00–0:20 — The Hook (Usefulness)
> "Thousands of Vienna restaurants, plumbers, and shops lose walk-in customers every week because their website doesn't match Google Maps, has no tap-to-call phone button, or misses Austrian Impressum/GDPR basics. **LokalCheck** finds those businesses, audits them live, and builds ready-to-send reports for both the shop owner and their web developer."

### 0:20–0:55 — Mode 1: Find Local Leads (Agent Capability + Creativity)
1. Open `http://localhost:3000` and click **Find Local Leads (City + Branch)**.
2. Keep `1020 Wien` + click **Restaurants** → **Find & Audit Leads**.
3. Show the **Live Lead Discovery Progress** (Apify / Olostep discovery → parallel live audits).
4. Point to the sorted lead cards: **lowest score / biggest problems at the top** with phone number, address, Google rating, and top 3 plain-language issues.
5. Click **Cold Email & Call Script** → show the personalized German/English outreach draft referencing that exact business's failing checks.

### 0:55–1:35 — Mode 2: Full Owner-Friendly Audit (Demo + DACH Focus)
1. On the top prospect, click **Open Full Audit & Reports**.
2. Show the **Website Health Score** + 4 plain-language categories (*Legal & Trust*, *Google Maps Match*, *Found on Google & AI*, *Mobile & Ease of Use*).
3. Scroll to **Business Info Match (Google Maps vs. Website)** and **What Needs Fixing** — completely understandable for a non-IT restaurant owner.

### 1:35–2:00 — Dual Report Creator (Owner vs. Technician)
1. In **Report Creator**, click **Owner Report → Open Printable / PDF** (clean 1-page white report in plain business language with Print/Save as PDF button).
2. Click **Technician Report → Open Printable / PDF** (full HTTP telemetry, exact missing tags, reconciled `LocalBusiness` JSON-LD, and copy-ready HTML patches).
> "One click finds local clients, diagnoses what's costing them business, and hands you both the Owner pitch report and the Developer fix sheet."
