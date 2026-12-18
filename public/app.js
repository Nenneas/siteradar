let currentLang = localStorage.getItem("siteradar_lang") === "en" ? "en" : "de";
let latestResult = null;
let latestLeadsResponse = null;
let showingAllAudited = false;
let activePatchTab = "head";
let activeEventSource = null;
let activeLeadsES = null;
let currentOutreachLead = null;
let outreachLang = currentLang;
const activeFilterPresets = new Set();

const $ = (id) => document.getElementById(id);

const FILTER_PRESETS = [
  { id: "weak_sites", de: "🔥 Schwache Websites (< 60)", en: "🔥 Weak Websites (< 60)", apply: { maxScore: 59 } },
  { id: "missing_legal", de: "⚖️ Impressum / DSGVO fehlt", en: "⚖️ Missing Legal / GDPR", apply: { mustHaveIssues: ["impressum", "privacy"] } },
  { id: "no_mobile_cta", de: "📱 Kein Mobil-Anruf-Button", en: "📱 No Mobile Call CTA", apply: { mustHaveIssues: ["tel", "mobile"] } },
  { id: "maps_mismatch", de: "📍 Google Maps Abweichung", en: "📍 Google Maps Mismatch", apply: { mustHaveIssues: ["maps"] } },
  { id: "high_rating_weak_site", de: "⭐ Gute Bewertung (≥ 4.0) + schwache Website", en: "⭐ High Rating (≥ 4.0) + Weak Site", apply: { minRating: 4.0, maxScore: 69 } },
];

const I18N = {
  de: {
    subtitle: "Website-Check & Kundenfinder für lokale Betriebe",
    debugLogs: "Debug-Log",
    tabAudit: "Website prüfen",
    tabLeads: "Kunden finden",
    auditHeroTitle: "Website in Sekunden auf Kunden- & Rechts-Lücken prüfen",
    auditHeroSub: "Live-Check für Impressum, DSGVO, Google Maps, KI-Sichtbarkeit, Mobilfreundlichkeit & passive Sicherheits-Updates.",
    demoLabel: "Live-Demo:",
    urlLabel: "Website-Adresse (URL)",
    bizLabel: "Firmenname",
    optional: "(optional)",
    bizPlaceholder: "z. B. Café Sperl",
    cityLabel: "Ort / PLZ",
    cityPlaceholder: "z. B. 4150 Rohrbach",
    checkBtn: "Website prüfen",
    manualMapsSummary: "Optionale Google-Maps-Daten manuell eingeben (Abgleich ohne Apify)",
    mmNamePh: "Firmenname auf Google Maps",
    mmAddrPh: "Adresse (z. B. Hauptplatz 1, 4150 Rohrbach)",
    mmPhonePh: "Telefon (z. B. +43 ...)",
    mmHoursPh: "Öffnungszeiten (z. B. Mo–Fr: 09:00–18:00)",
    mmWebPh: "Website-URL auf Maps",
    liveProgress: "Live-Fortschritt",
    kpiCritical: "Kritische Probleme",
    kpiMaps: "Google Maps Abgleich",
    kpiSecurity: "Sicherheit & Updates",
    kpiEffort: "Handlungsbedarf",
    subOverview: "Übersicht & Probleme",
    subReports: "Berichte (Inhaber & Techniker)",
    subFixes: "Code-Fixes",
    subMaps: "Google Maps Abgleich",
    secBoxTitle: "Passive Sicherheits- & Update-Hinweise (OSV.dev)",
    issuesTitle: "Priorisierte Verbesserungen",
    issuesSub: "Nach Kunden- und Rechtswirkung sortiert — oberste Punkte zuerst beheben.",
    showTechWording: "Technische Details",
    reportCreatorTitle: "Berichts-Ersteller (Kunden & Partner)",
    reportCreatorSub: "Erstelle einen verständlichen Inhaber-Bericht oder eine vollständige Entwickler-Übergabe als PDF/HTML oder Markdown.",
    partnerNamePh: "Optional: Dein Name / Firma (Fußzeile)",
    partnerEmailPh: "Optional: Deine E-Mail",
    partnerPhonePh: "Optional: Deine Telefonnummer",
    ownerTag: "Für Betriebsinhaber",
    ownerReportTitle: "Inhaber-Bericht (ohne IT-Fachsprache)",
    ownerReportDesc: "Klare Gesamtbewertung, was gut läuft vs. was Kunden kostet, und eine einfache Prioritätenliste.",
    techTag: "Für Web-Entwickler",
    techReportTitle: "Techniker-Bericht (Agentur-Übergabe)",
    techReportDesc: "Geprüfte URLs, HTTP-Status, CVE/Update-Hinweise, Google-Maps-Diff und fertige HTML-/JSON-LD-Bausteine.",
    openPdfBtn: "Druckansicht / PDF",
    dlMdBtn: ".md speichern",
    patchesTitle: "Fertige Code-Lösungen zum Einfügen",
    copyPatchBtn: "Aktive Lösung kopieren",
    patchTabHead: "Google- & WhatsApp-Tags",
    patchTabJsonLd: "Google- & KI-Visitenkarte",
    patchTabDach: "Rechts-Checkliste",
    patchTabCta: "Handy-Anrufbutton HTML",
    matchTitle: "Google Maps vs. Website Abgleich",
    colDetail: "Angabe",
    colMaps: "Google Maps / Eintrag",
    colSite: "Auf Website",
    colStatus: "Abgleich",
    colNote: "Hinweis",
    leadsHeading: "Lokale Betriebe mit Website-Potenzial finden",
    leadsSub: "Live-Suche in ganz Österreich/DACH über OpenStreetMap, Olostep oder Apify. Die heißesten Chancen stehen automatisch ganz oben.",
    quickBranches: "Branchen:",
    leadLocLabel: "Ort / PLZ / Stadt",
    leadLocPh: "z. B. 4150 Rohrbach, Ulrichsberg 4161, 1020 Wien",
    leadBranchLabel: "Branche",
    leadBranchPh: "z. B. Restaurants, Installateur, Friseur",
    leadLimitLabel: "Anzahl",
    findLeadsBtn: "Betriebe finden",
    presetFiltersLabel: "Vordefinierte Such-Filter:",
    morePrefsSummary: "Such-Präferenzen verfeinern (Umkreis, Max.-Score, Telefon, Stichwörter)",
    prefRadiusLbl: "Umkreis / Radius",
    prefMaxScoreLbl: "Max. Website-Score",
    optAllScore: "Alle (100)",
    prefKeywordsLbl: "Eigene Stichwörter / Fokus",
    prefKeywordsPh: "z. B. Heuriger, Familienbetrieb, Reservierung",
    prefOnlyPhoneLbl: "Nur mit Telefonnummer",
    prefOnlyWebsiteLbl: "Nur mit Website",
    leadsProgTitle: "Live-Fortschritt Kundensuche",
    leadKpiFound: "Gefundene Betriebe",
    leadKpiHot: "Heiße Leads (< 60)",
    leadKpiAvg: "Durchschnitts-Score",
    leadKpiSource: "Datenquelle",
    showAllAudited: "Alle geprüften anzeigen",
    outreachNote: "Nur Entwurf — bitte prüfen und selbst per E-Mail oder Telefon senden.",
    closeBtn: "Schließen",
    emailSubjectLbl: "E-Mail-Betreff",
    emailDraftLbl: "E-Mail-Entwurf",
    callScriptLbl: "30-Sekunden-Telefon-Einstieg",
    copyBtn: "Kopieren",
    copied: "Kopiert!",
    logsTitle: "SiteRadar Debug-Log",
    logsSub: "Bereinigte Log-Datei (API-Keys & Tokens automatisch geschwärzt).",
    downloadLogBtn: "Log-Datei herunterladen (.log)",
    copyLogsBtn: "Logs kopieren",
    refreshBtn: "Aktualisieren",
    branches: ["Restaurants", "Installateur", "Friseur", "Zahnarzt", "Autowerkstatt", "Cafés"],
    gradeWord: "Note",
    pagesChecked: "Seite(n) geprüft",
    itemsWord: "Punkt(e)",
    noIssues: "Keine Probleme gefunden — sehr gut!",
    openFullAudit: "Prüfen & Berichte",
    outreachBtn: "Akquise-Text",
    running: "Läuft...",
    done: "Fertig",
    searching: "Suche & prüfe...",
    effortHigh: "Hoch (sofort)",
    effortMed: "Mittel",
    effortLow: "Gering",
    secOk: "Keine CVEs",
    secFound: (n) => `${n} Hinweis(e)`,
    filterSummary: (m, total) => `${m} von ${total} Betrieben passen zu deinen Such-Präferenzen.`,
  },
  en: {
    subtitle: "Local Website Intelligence & Fix Agent",
    debugLogs: "Debug Log",
    tabAudit: "Audit Website",
    tabLeads: "Find Leads",
    auditHeroTitle: "Audit any local business website in seconds",
    auditHeroSub: "Live check for DACH legal compliance, Google Maps match, AI search readiness, mobile usability & passive security updates.",
    demoLabel: "Live Demo:",
    urlLabel: "Website URL",
    bizLabel: "Business Name",
    optional: "(optional)",
    bizPlaceholder: "e.g. Café Sperl",
    cityLabel: "City / Postal Code",
    cityPlaceholder: "e.g. 4150 Rohrbach",
    checkBtn: "Run Audit",
    manualMapsSummary: "Optional: enter Google Maps details manually (test match without Apify)",
    mmNamePh: "Google Maps Name",
    mmAddrPh: "Address (e.g. Hauptplatz 1, 4150 Rohrbach)",
    mmPhonePh: "Phone (e.g. +43 ...)",
    mmHoursPh: "Opening Hours (e.g. Mo–Fr: 09:00–18:00)",
    mmWebPh: "Website URL on Maps",
    liveProgress: "Live Progress",
    kpiCritical: "Critical Issues",
    kpiMaps: "Google Maps Match",
    kpiSecurity: "Security & Updates",
    kpiEffort: "Action Needed",
    subOverview: "Overview & Issues",
    subReports: "Reports (Owner & Tech)",
    subFixes: "Code Fixes",
    subMaps: "Google Maps Match",
    secBoxTitle: "Passive Security & Update Advisories (OSV.dev)",
    issuesTitle: "Prioritized Improvements",
    issuesSub: "Sorted by customer and legal impact — fix top items first.",
    showTechWording: "Technical wording",
    reportCreatorTitle: "Report Creator (Customers & Partners)",
    reportCreatorSub: "Export a plain-language Owner Report or full Technician Handoff as printable PDF/HTML or Markdown.",
    partnerNamePh: "Optional: Your Name / Agency (footer)",
    partnerEmailPh: "Optional: Your Email",
    partnerPhonePh: "Optional: Your Phone",
    ownerTag: "For Business Owners",
    ownerReportTitle: "Owner Report (Non-IT Friendly)",
    ownerReportDesc: "Clear health score, what's working vs. costing customers right now, and a simple priority list.",
    techTag: "For Web Developers",
    techReportTitle: "Technician Report (Agency Handoff)",
    techReportDesc: "Crawled URLs, HTTP statuses, CVE/update advisories, Google Maps diff, and copy-ready HTML / JSON-LD snippets.",
    openPdfBtn: "Printable / PDF",
    dlMdBtn: "Save .md",
    patchesTitle: "Copy-Ready Code Fixes",
    copyPatchBtn: "Copy Active Fix",
    patchTabHead: "Google & Social Tags",
    patchTabJsonLd: "Google & AI Business Card",
    patchTabDach: "Legal Checklist",
    patchTabCta: "Mobile Call Button HTML",
    matchTitle: "Google Maps vs. Website Match",
    colDetail: "Detail",
    colMaps: "Google Maps / Listing",
    colSite: "On Website",
    colStatus: "Match",
    colNote: "Note",
    leadsHeading: "Find Local Businesses With Weak Websites",
    leadsSub: "Live discovery across Austria/DACH via OpenStreetMap, Olostep, or Apify. Hottest prospects appear first.",
    quickBranches: "Branches:",
    leadLocLabel: "City / Town / Postal Code",
    leadLocPh: "e.g. 4150 Rohrbach, Ulrichsberg 4161, 1020 Wien",
    leadBranchLabel: "Branch",
    leadBranchPh: "e.g. Restaurants, Plumbers, Hair Salons",
    leadLimitLabel: "Count",
    findLeadsBtn: "Find & Audit Leads",
    presetFiltersLabel: "Predefined Search Filters:",
    morePrefsSummary: "Refine search preferences (radius, max score, phone, custom keywords)",
    prefRadiusLbl: "Radius",
    prefMaxScoreLbl: "Max Website Score",
    optAllScore: "All (100)",
    prefKeywordsLbl: "Custom Keywords / Focus",
    prefKeywordsPh: "e.g. Family-run, Online booking",
    prefOnlyPhoneLbl: "Only with phone number",
    prefOnlyWebsiteLbl: "Only with website",
    leadsProgTitle: "Live Lead Discovery Progress",
    leadKpiFound: "Businesses Found",
    leadKpiHot: "Hot Leads (< 60)",
    leadKpiAvg: "Average Score",
    leadKpiSource: "Data Source",
    showAllAudited: "Show all audited",
    outreachNote: "Draft only — review and send manually from your own email or phone.",
    closeBtn: "Close",
    emailSubjectLbl: "Email Subject",
    emailDraftLbl: "Cold Email Draft",
    callScriptLbl: "30-Second Cold Call Opener",
    copyBtn: "Copy",
    copied: "Copied!",
    logsTitle: "SiteRadar Debug Log",
    logsSub: "Sanitized persistent log file (API keys & tokens automatically redacted).",
    downloadLogBtn: "Download Log File (.log)",
    copyLogsBtn: "Copy Logs",
    refreshBtn: "Refresh",
    branches: ["Restaurants", "Installateur / Plumbers", "Hair Salons", "Dentists", "Auto Repair", "Cafes"],
    gradeWord: "Grade",
    pagesChecked: "page(s) checked",
    itemsWord: "item(s)",
    noIssues: "No issues found — great job!",
    openFullAudit: "Audit & Reports",
    outreachBtn: "Outreach Pitch",
    running: "Checking...",
    done: "Complete",
    searching: "Searching & Auditing...",
    effortHigh: "High (urgent)",
    effortMed: "Medium",
    effortLow: "Low",
    secOk: "No CVEs",
    secFound: (n) => `${n} advisory(ies)`,
    filterSummary: (m, total) => `${m} of ${total} audited businesses match your search preferences.`,
  },
};

function t(key) { return I18N[currentLang][key]; }

function esc(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderFilterPresetChips() {
  $("leadFilterPresets").innerHTML = FILTER_PRESETS.map(
    (p) => `<button type="button" class="chip-btn ${activeFilterPresets.has(p.id) ? "active" : ""}" data-filter-preset="${p.id}">${esc(p[currentLang])}</button>`
  ).join("");
}

function applyUiLanguage() {
  document.documentElement.lang = currentLang;
  $("langDeBtn").classList.toggle("active", currentLang === "de");
  $("langEnBtn").classList.toggle("active", currentLang === "en");

  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const k = el.dataset.i18n;
    if (typeof I18N[currentLang][k] === "string") el.textContent = I18N[currentLang][k];
  });
  document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    const k = el.dataset.i18nPlaceholder;
    if (typeof I18N[currentLang][k] === "string") el.placeholder = I18N[currentLang][k];
  });

  $("branchChips").innerHTML = I18N[currentLang].branches
    .map((b) => `<button type="button" class="chip-btn" data-branch="${esc(b)}">${esc(b)}</button>`)
    .join("");

  renderFilterPresetChips();

  outreachLang = currentLang;
  document.querySelectorAll("#outreachLangTabs .pill-tab").forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.lang === outreachLang);
  });

  if (latestResult) renderResult(latestResult);
  if (latestLeadsResponse) renderLeads(latestLeadsResponse);
}

function setLanguage(lang) {
  currentLang = lang === "en" ? "en" : "de";
  localStorage.setItem("siteradar_lang", currentLang);
  applyUiLanguage();
}

function switchMode(mode) {
  const isAudit = mode === "audit";
  $("modeAuditBtn").classList.toggle("active", isAudit);
  $("modeLeadsBtn").classList.toggle("active", !isAudit);
  $("auditModeView").classList.toggle("hidden", !isAudit);
  $("leadsModeView").classList.toggle("hidden", isAudit);
}

function switchAuditSubTab(subtab) {
  document.querySelectorAll("#auditSubTabs .subtab").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.subtab === subtab);
  });
  ["overview", "reports", "fixes", "maps"].forEach((id) => {
    $(`subtab-${id}`).classList.toggle("hidden", id !== subtab);
  });
}

async function init() {
  applyUiLanguage();
  try {
    const [healthRes, presetRes] = await Promise.all([
      fetch("/api/health").then((r) => r.json()),
      fetch("/api/presets").then((r) => r.json()),
    ]);

    const p = healthRes.providers || {};
    const activeNames = [p.grok ? "Grok" : null, p.apify ? "Apify" : null, p.olostep ? "Olostep" : null, "OSM"].filter(Boolean);
    $("providerStatusText").textContent = activeNames.join(" · ");

    const presets = presetRes.presets || [];
    $("presetButtons").innerHTML = presets
      .map((pr) => `<button type="button" class="chip-btn" data-id="${esc(pr.id)}">${esc(pr.label)}</button>`)
      .join("");

    $("presetButtons").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-id]");
      if (!btn) return;
      const preset = presets.find((x) => x.id === btn.dataset.id);
      if (!preset) return;
      $("urlInput").value = preset.url;
      $("businessInput").value = preset.businessName || "";
      $("cityInput").value = preset.city || "";
      clearManualMaps();
      startAudit();
    });
  } catch (err) {
    console.error("Init error", err);
  }
}

function clearManualMaps() {
  ["mmName", "mmAddress", "mmPhone", "mmHours", "mmWebsite"].forEach((id) => { $(id).value = ""; });
}

function collectManualMaps() {
  const m = {
    name: $("mmName").value.trim() || undefined,
    address: $("mmAddress").value.trim() || undefined,
    phone: $("mmPhone").value.trim() || undefined,
    hours: $("mmHours").value.trim() || undefined,
    website: $("mmWebsite").value.trim() || undefined,
  };
  return Object.values(m).some(Boolean) ? m : null;
}

function collectPartnerFooter() {
  const p = {
    name: $("partnerName").value.trim() || undefined,
    email: $("partnerEmail").value.trim() || undefined,
    phone: $("partnerPhone").value.trim() || undefined,
  };
  return Object.values(p).some(Boolean) ? p : undefined;
}

function collectLeadPreferences() {
  const prefs = {
    radiusKm: Number($("prefRadius").value || 25),
    maxScore: Number($("prefMaxScore").value || 100),
    onlyWithPhone: $("prefOnlyPhone").checked,
    onlyWithWebsite: $("prefOnlyWebsite").checked,
    customKeywords: $("prefKeywords").value.trim() || undefined,
    mustHaveIssues: [],
    presets: Array.from(activeFilterPresets),
  };

  for (const id of activeFilterPresets) {
    const preset = FILTER_PRESETS.find((p) => p.id === id);
    if (!preset) continue;
    if (preset.apply.maxScore !== undefined) prefs.maxScore = Math.min(prefs.maxScore, preset.apply.maxScore);
    if (preset.apply.minRating !== undefined) prefs.minRating = Math.max(prefs.minRating || 0, preset.apply.minRating);
    if (preset.apply.mustHaveIssues) {
      for (const f of preset.apply.mustHaveIssues) {
        if (!prefs.mustHaveIssues.includes(f)) prefs.mustHaveIssues.push(f);
      }
    }
  }
  if (!prefs.mustHaveIssues.length) delete prefs.mustHaveIssues;
  return prefs;
}

function appendStep(listEl, step) {
  const li = document.createElement("li");
  li.className = "step-item";
  li.innerHTML = `
    <span class="step-dot ${esc(step.status || "running")}"></span>
    <span>${esc(step.message)}</span>
    ${step.durationMs !== undefined ? `<span class="step-ms">${step.durationMs} ms</span>` : ""}
  `;
  listEl.appendChild(li);
}

function startAudit() {
  const url = $("urlInput").value.trim();
  if (!url) return;
  if (activeEventSource) { activeEventSource.close(); activeEventSource = null; }

  $("errorBanner").classList.add("hidden");
  $("resultsArea").classList.add("hidden");
  $("stepsCard").classList.remove("hidden");
  $("stepFeed").innerHTML = "";
  $("runStatusBadge").textContent = t("running");
  $("runStatusBadge").className = "badge badge-info";
  $("runBtn").disabled = true;

  const params = new URLSearchParams({ url, lang: currentLang });
  const biz = $("businessInput").value.trim();
  const city = $("cityInput").value.trim();
  if (biz) params.set("businessName", biz);
  if (city) params.set("city", city);
  const manual = collectManualMaps();
  if (manual) params.set("manualMaps", JSON.stringify(manual));

  const es = new EventSource(`/api/audit/stream?${params.toString()}`);
  activeEventSource = es;

  es.addEventListener("step", (ev) => appendStep($("stepFeed"), JSON.parse(ev.data)));
  es.addEventListener("result", (ev) => {
    latestResult = JSON.parse(ev.data);
    es.close();
    activeEventSource = null;
    $("runBtn").disabled = false;
    $("runStatusBadge").textContent = t("done");
    $("runStatusBadge").className = "badge badge-green";
    renderResult(latestResult);
  });
  es.addEventListener("error", (ev) => {
    let msg = currentLang === "de" ? "Prüfung fehlgeschlagen. Website erreichbar?" : "Audit failed. Check if the URL is reachable.";
    if (ev.data) { try { msg = JSON.parse(ev.data).error || msg; } catch {} }
    es.close();
    activeEventSource = null;
    $("runBtn").disabled = false;
    $("runStatusBadge").textContent = "Error";
    $("runStatusBadge").className = "badge badge-red";
    $("errorBanner").textContent = msg;
    $("errorBanner").classList.remove("hidden");
  });
}

function barClass(score) {
  if (score >= 75) return "bar-good";
  if (score >= 50) return "bar-mid";
  return "bar-bad";
}

function renderSecurityAdvisories() {
  const sec = latestResult?.audit?.securityAdvisories || [];
  if (!sec.length) {
    $("securityBox").classList.add("hidden");
    return;
  }
  $("securityBox").classList.remove("hidden");
  $("secBadge").textContent = t("secFound")(sec.length);
  const showTech = $("techDetailsToggle").checked;
  $("securityList").innerHTML = sec
    .map(
      (s) => `
      <div class="issue-item sev-${esc(s.severity)}">
        <div class="issue-head">
          <span class="sev-tag">${esc(s.severity)}</span>
          <span class="issue-title">${esc(s.component)} ${esc(s.version)}${s.cveIds?.length ? ` (${esc(s.cveIds.slice(0, 3).join(", "))})` : ""}</span>
        </div>
        <p class="issue-exp">${esc(showTech ? s.techDetail : s.ownerSummary)}</p>
        <p class="issue-impact"><strong>Fix:</strong> ${esc(s.recommendation)}${s.advisoryUrl ? ` · <a href="${esc(s.advisoryUrl)}" target="_blank" rel="noopener">Advisory</a>` : ""}</p>
      </div>`
    )
    .join("");
}

function renderIssues() {
  if (!latestResult) return;
  renderSecurityAdvisories();
  const showTech = $("techDetailsToggle").checked;
  const issues = latestResult.audit.issues;
  $("issueCountBadge").textContent = `${issues.length} ${t("itemsWord")}`;
  if (!issues.length) {
    $("issuesList").innerHTML = `<p class="muted">${esc(t("noIssues"))}</p>`;
    return;
  }
  $("issuesList").innerHTML = issues
    .map((iss) => {
      const title = showTech ? iss.title : iss.ownerTitle || iss.title;
      const exp = showTech ? iss.explanation : iss.ownerExplanation || iss.explanation;
      return `
        <div class="issue-item sev-${esc(iss.severity)}">
          <div class="issue-head">
            <span class="sev-tag">${esc(iss.severity)}</span>
            <span class="issue-title">${esc(title)}</span>
          </div>
          <p class="issue-exp">${esc(exp)}</p>
          ${showTech ? `<p class="issue-impact"><strong>Impact:</strong> ${esc(iss.impact)}</p>` : ""}
        </div>`;
    })
    .join("");
}

function renderResult(data) {
  const { audit, crawl, maps, fixes } = data;
  $("resultsArea").classList.remove("hidden");

  $("overallScoreVal").textContent = audit.overallScore;
  $("scoreRing").style.setProperty("--pct", `${audit.overallScore}%`);
  $("gradeBadge").textContent = `${t("gradeWord")} ${audit.grade}`;
  $("crawlMeta").textContent = `${crawl.pages.length} ${t("pagesChecked")} · ${crawl.durationMs} ms`;

  const critCount = audit.issues.filter((i) => i.severity === "critical" || i.severity === "high").length;
  $("kpiCriticalVal").textContent = String(critCount);
  const mapsCat = audit.categories.find((c) => c.key === "maps");
  $("kpiMapsVal").textContent = mapsCat ? `${mapsCat.score}/100` : "—";
  const secCount = (audit.securityAdvisories || []).length;
  $("kpiSecurityVal").textContent = secCount ? t("secFound")(secCount) : t("secOk");
  $("kpiEffortVal").textContent =
    audit.overallScore < 60 ? t("effortHigh") : audit.overallScore < 80 ? t("effortMed") : t("effortLow");

  $("execSummary").textContent = fixes.executiveSummary;
  $("fixGenBadge").textContent = fixes.generator === "grok" ? `Grok AI (${fixes.model})` : "SiteRadar Engine";

  $("categoryBars").innerHTML = audit.categories
    .map(
      (c) => `
      <div class="cat-box">
        <div class="cat-top"><span>${esc(c.label)}</span><span>${c.score}/100</span></div>
        <div class="bar-track"><div class="bar-fill ${barClass(c.score)}" style="width:${c.score}%"></div></div>
      </div>`
    )
    .join("");

  $("mapsStatusBadge").textContent = maps.status;
  $("mapsNote").textContent = maps.note || (maps.rating ? `Rating: ${maps.rating}★ (${maps.reviewCount || 0})` : maps.query);

  $("napTableBody").innerHTML = audit.napDiff
    .map(
      (r) => `
      <tr>
        <td><strong>${esc(r.field)}</strong></td>
        <td>${esc(r.mapsValue || "—")}</td>
        <td>${esc(r.websiteValue || "—")}</td>
        <td><span class="diff-badge diff-${esc(r.status)}">${esc(r.status.replace(/_/g, " "))}</span></td>
        <td>${esc(r.detail)}</td>
      </tr>`
    )
    .join("");

  renderIssues();
  $("dachDisclaimer").textContent = audit.dachDisclaimer;
  renderActivePatch();
}

function getActivePatchText() {
  if (!latestResult) return "";
  const f = latestResult.fixes;
  if (activePatchTab === "head") return f.headSeoSnippet;
  if (activePatchTab === "jsonld") return f.localBusinessJsonLd;
  if (activePatchTab === "cta") return f.contactCtaHtml;
  return f.dachChecklist.map((d) => `[${d.status.toUpperCase()}] ${d.item}: ${d.detail}`).join("\n");
}

function renderActivePatch() {
  if (!latestResult) return;
  if (activePatchTab === "dach") {
    $("patchCodeWrap").classList.add("hidden");
    $("dachChecklistWrap").classList.remove("hidden");
    $("dachChecklistWrap").innerHTML = latestResult.fixes.dachChecklist
      .map((d) => {
        const icon = d.status === "ok" ? "✓" : d.status === "missing" ? "✕" : "!";
        return `
          <div class="check-row">
            <span class="check-icon check-${esc(d.status)}">${icon}</span>
            <div><strong>${esc(d.item)}</strong><div class="muted">${esc(d.detail)}</div></div>
          </div>`;
      })
      .join("");
  } else {
    $("dachChecklistWrap").classList.add("hidden");
    $("patchCodeWrap").classList.remove("hidden");
    $("patchCode").textContent = getActivePatchText();
  }
}

async function getFreshReports() {
  if (!latestResult) return null;
  const partner = collectPartnerFooter();
  try {
    const res = await fetch("/api/reports/render", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        crawl: latestResult.crawl,
        maps: latestResult.maps,
        audit: latestResult.audit,
        fixes: latestResult.fixes,
        partner,
        lang: currentLang,
      }),
    });
    if (res.ok) return (await res.json()).reports;
  } catch {}
  return latestResult.reports;
}

function openPrintableHtml(htmlContent) {
  const win = window.open("", "_blank");
  if (!win) { downloadFile(htmlContent, "siteradar-report.html", "text/html;charset=utf-8"); return; }
  win.document.open();
  win.document.write(htmlContent);
  win.document.close();
}

function downloadFile(content, filename, mime) {
  const blob = new Blob([content], { type: mime });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

function startLeadDiscovery() {
  const location = $("leadLocationInput").value.trim();
  const branch = $("leadBranchInput").value.trim();
  const limit = $("leadLimitSelect").value;
  if (!location || !branch) return;
  if (activeLeadsES) { activeLeadsES.close(); activeLeadsES = null; }

  showingAllAudited = false;
  $("leadsErrorBanner").classList.add("hidden");
  $("leadsResultsSection").classList.add("hidden");
  $("leadsProgressCard").classList.remove("hidden");
  $("leadsProgressFeed").innerHTML = "";
  $("leadsStatusBadge").textContent = t("searching");
  $("leadsStatusBadge").className = "badge badge-info";
  $("findLeadsBtn").disabled = true;

  const preferences = collectLeadPreferences();
  const params = new URLSearchParams({
    location,
    branch,
    limit,
    lang: currentLang,
    preferences: JSON.stringify(preferences),
  });

  const es = new EventSource(`/api/leads/stream?${params.toString()}`);
  activeLeadsES = es;

  es.addEventListener("progress", (ev) => {
    const data = JSON.parse(ev.data);
    appendStep($("leadsProgressFeed"), { status: "running", message: data.message });
  });
  es.addEventListener("result", (ev) => {
    latestLeadsResponse = JSON.parse(ev.data);
    es.close();
    activeLeadsES = null;
    $("findLeadsBtn").disabled = false;
    $("leadsStatusBadge").textContent = `${latestLeadsResponse.leads.length}/${latestLeadsResponse.totalAudited} · ${Math.max(1, Math.round(latestLeadsResponse.durationMs / 1000))}s`;
    $("leadsStatusBadge").className = "badge badge-green";
    appendStep($("leadsProgressFeed"), {
      status: latestLeadsResponse.totalAudited ? "done" : "warn",
      message: latestLeadsResponse.sourceNote,
      durationMs: latestLeadsResponse.durationMs,
    });
    renderLeads(latestLeadsResponse);
  });
  es.addEventListener("error", (ev) => {
    let msg = currentLang === "de" ? "Kundensuche fehlgeschlagen." : "Lead discovery failed.";
    if (ev.data) { try { msg = JSON.parse(ev.data).error || msg; } catch {} }
    es.close();
    activeLeadsES = null;
    $("findLeadsBtn").disabled = false;
    $("leadsStatusBadge").textContent = "Error";
    $("leadsStatusBadge").className = "badge badge-red";
    $("leadsErrorBanner").textContent = msg;
    $("leadsErrorBanner").classList.remove("hidden");
  });
}

function leadScoreClass(score) {
  if (score < 60) return "lead-score-hot";
  if (score < 78) return "lead-score-warm";
  return "lead-score-good";
}

function renderLeads(data) {
  $("leadsResultsSection").classList.remove("hidden");
  const list = showingAllAudited ? (data.allLeads || data.leads) : data.leads;
  const totalAudited = data.totalAudited ?? list.length;

  const hotCount = list.filter((l) => l.overallScore < 60).length;
  const avg = list.length ? Math.round(list.reduce((s, l) => s + l.overallScore, 0) / list.length) : 0;

  $("leadKpiFoundVal").textContent = String(list.length);
  $("leadKpiHotVal").textContent = String(hotCount);
  $("leadKpiAvgVal").textContent = list.length ? `${avg}/100` : "—";
  $("leadKpiSourceVal").textContent = data.source.toUpperCase();
  $("leadsSourceNote").textContent = data.sourceNote;

  const wasFiltered = !showingAllAudited && totalAudited > data.leads.length;
  $("leadsFilterBanner").classList.toggle("hidden", !wasFiltered);
  if (wasFiltered) $("leadsFilterText").textContent = t("filterSummary")(data.leads.length, totalAudited);

  if (!list.length) {
    $("leadsGrid").innerHTML = `<div class="panel"><p class="muted">${esc(data.sourceNote)}</p></div>`;
    return;
  }

  $("leadsGrid").innerHTML = list
    .map((lead, idx) => {
      const telHref = lead.phone ? lead.phone.replace(/[^+\d]/g, "") : "";
      const host = (() => { try { return new URL(lead.website || "").hostname.replace(/^www\./, ""); } catch { return lead.website || ""; } })();
      return `
        <article class="lead-card">
          <div class="lead-top">
            <div>
              <h3 class="lead-name">${idx + 1}. ${esc(lead.name)}</h3>
              <div class="lead-sub">${esc(lead.branch)}${lead.rating ? ` · ★ ${lead.rating} (${lead.reviewCount || 0})` : ""}</div>
            </div>
            <span class="lead-score-pill ${leadScoreClass(lead.overallScore)}">${lead.overallScore}/100</span>
          </div>

          <div class="lead-pills">
            ${lead.address ? `<span class="info-pill">📍 ${esc(lead.address)}</span>` : ""}
            ${lead.phone ? `<a class="info-pill" href="tel:${esc(telHref)}">📞 ${esc(lead.phone)}</a>` : ""}
            ${lead.website ? `<a class="info-pill" href="${esc(lead.website)}" target="_blank" rel="noopener">🌐 ${esc(host)}</a>` : ""}
          </div>

          <div class="lead-tags">
            ${lead.topIssues.slice(0, 3).map((i) => `<div class="problem-tag">${esc(i.title)}</div>`).join("")}
          </div>

          <div class="lead-actions">
            <button type="button" class="btn-primary-sm" data-open-lead="${esc(lead.id)}" ${lead.fullAudit ? "" : "disabled"}>
              ${esc(t("openFullAudit"))}
            </button>
            <button type="button" class="btn-secondary" data-outreach-lead="${esc(lead.id)}">
              ${esc(t("outreachBtn"))}
            </button>
          </div>
        </article>`;
    })
    .join("");
}

function findLeadById(id) {
  if (!latestLeadsResponse) return null;
  return (latestLeadsResponse.allLeads || latestLeadsResponse.leads || []).find((l) => l.id === id) || null;
}

function openOutreachModal(lead) {
  currentOutreachLead = lead;
  outreachLang = currentLang;
  document.querySelectorAll("#outreachLangTabs .pill-tab").forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.lang === outreachLang);
  });
  $("outreachModalTitle").textContent = `${lead.name} (${lead.overallScore}/100)`;
  renderOutreachContent();
  $("outreachModal").classList.remove("hidden");
}

function renderOutreachContent() {
  if (!currentOutreachLead) return;
  const pack = currentOutreachLead.outreach[outreachLang] || currentOutreachLead.outreach.de;
  $("outreachSubject").textContent = pack.subject;
  $("outreachEmail").textContent = pack.email;
  $("outreachCall").textContent = pack.callScript;
}

async function loadDebugLogs() {
  $("debugLogsPre").textContent = "...";
  try {
    const res = await fetch("/api/debug/logs");
    const data = await res.json();
    if (data.filePath) $("logsFilePathNote").textContent = `${data.filePath} (${data.count} lines)`;
    if (data.providers) {
      const p = data.providers;
      $("logsProvidersBar").innerHTML = [
        ["Grok", p.grok],
        ["Apify", p.apify],
        ["Olostep", p.olostep],
        ["OpenStreetMap", p.openstreetmap],
        ["Langfuse", p.langfuse],
      ]
        .map(([n, on]) => `<span class="badge ${on ? "badge-green" : ""}">${n}: ${on ? "ON" : "OFF"}</span>`)
        .join("");
    }
    $("debugLogsPre").textContent = (data.lines && data.lines.length) ? data.lines.join("\n") : "No logs yet.";
  } catch (err) {
    $("debugLogsPre").textContent = "Failed to load debug logs: " + err;
  }
}

async function copyText(text, btn) {
  await navigator.clipboard.writeText(text);
  const prev = btn.textContent;
  btn.textContent = t("copied");
  setTimeout(() => { btn.textContent = prev; }, 1300);
}

$("langDeBtn").addEventListener("click", () => setLanguage("de"));
$("langEnBtn").addEventListener("click", () => setLanguage("en"));
$("modeAuditBtn").addEventListener("click", () => switchMode("audit"));
$("modeLeadsBtn").addEventListener("click", () => switchMode("leads"));
$("auditSubTabs").addEventListener("click", (e) => { const btn = e.target.closest("[data-subtab]"); if (btn) switchAuditSubTab(btn.dataset.subtab); });
$("auditForm").addEventListener("submit", (e) => { e.preventDefault(); startAudit(); });
$("leadsForm").addEventListener("submit", (e) => { e.preventDefault(); startLeadDiscovery(); });
$("branchChips").addEventListener("click", (e) => { const btn = e.target.closest("[data-branch]"); if (btn) $("leadBranchInput").value = btn.dataset.branch; });
$("leadFilterPresets").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-filter-preset]");
  if (!btn) return;
  const id = btn.dataset.filterPreset;
  if (activeFilterPresets.has(id)) activeFilterPresets.delete(id);
  else activeFilterPresets.add(id);
  renderFilterPresetChips();
});
$("showAllLeadsBtn").addEventListener("click", () => { showingAllAudited = true; if (latestLeadsResponse) renderLeads(latestLeadsResponse); });
$("techDetailsToggle").addEventListener("change", renderIssues);
$("patchTabs").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-tab]");
  if (!btn) return;
  activePatchTab = btn.dataset.tab;
  document.querySelectorAll("#patchTabs .pill-tab").forEach((tEl) => tEl.classList.toggle("active", tEl === btn));
  renderActivePatch();
});
$("copyActivePatchBtn").addEventListener("click", () => { const txt = getActivePatchText(); if (txt) void copyText(txt, $("copyActivePatchBtn")); });
$("openOwnerHtmlBtn").addEventListener("click", async () => { const r = await getFreshReports(); if (r) openPrintableHtml(r.ownerHtml); });
$("dlOwnerMdBtn").addEventListener("click", async () => {
  const r = await getFreshReports();
  if (!r || !latestResult) return;
  const host = new URL(latestResult.url).hostname.replace(/[^a-z0-9.-]/gi, "_");
  downloadFile(r.ownerMarkdown, `siteradar-inhaber-${host}.md`, "text/markdown;charset=utf-8");
});
$("openTechHtmlBtn").addEventListener("click", async () => { const r = await getFreshReports(); if (r) openPrintableHtml(r.technicianHtml); });
$("dlTechMdBtn").addEventListener("click", async () => {
  const r = await getFreshReports();
  if (!r || !latestResult) return;
  const host = new URL(latestResult.url).hostname.replace(/[^a-z0-9.-]/gi, "_");
  downloadFile(r.technicianMarkdown, `siteradar-techniker-${host}.md`, "text/markdown;charset=utf-8");
});
$("leadsGrid").addEventListener("click", (e) => {
  const openBtn = e.target.closest("[data-open-lead]");
  if (openBtn) {
    const lead = findLeadById(openBtn.dataset.openLead);
    if (lead?.fullAudit) {
      latestResult = lead.fullAudit;
      $("urlInput").value = lead.website || "";
      $("businessInput").value = lead.name || "";
      $("stepsCard").classList.add("hidden");
      switchMode("audit");
      switchAuditSubTab("overview");
      renderResult(lead.fullAudit);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    return;
  }
  const outreachBtn = e.target.closest("[data-outreach-lead]");
  if (outreachBtn) { const lead = findLeadById(outreachBtn.dataset.outreachLead); if (lead) openOutreachModal(lead); }
});
$("outreachLangTabs").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-lang]");
  if (!btn) return;
  outreachLang = btn.dataset.lang;
  document.querySelectorAll("#outreachLangTabs .pill-tab").forEach((tEl) => tEl.classList.toggle("active", tEl === btn));
  renderOutreachContent();
});
$("copySubjectBtn").addEventListener("click", () => void copyText($("outreachSubject").textContent, $("copySubjectBtn")));
$("copyEmailBtn").addEventListener("click", () => void copyText($("outreachEmail").textContent, $("copyEmailBtn")));
$("copyCallBtn").addEventListener("click", () => void copyText($("outreachCall").textContent, $("copyCallBtn")));
$("openLogsBtn").addEventListener("click", () => { $("logsModal").classList.remove("hidden"); void loadDebugLogs(); });
$("refreshLogsBtn").addEventListener("click", () => void loadDebugLogs());
$("copyLogsBtn").addEventListener("click", () => void copyText($("debugLogsPre").textContent, $("copyLogsBtn")));
document.addEventListener("click", (e) => { const c = e.target.closest("[data-close]"); if (c) $(c.dataset.close).classList.add("hidden"); });

init();
