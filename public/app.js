let currentLang = localStorage.getItem("lokalcheck_lang") === "en" ? "en" : "de";
let latestResult = null;
let latestLeadsResponse = null;
let latestLeads = [];
let activeTab = "head";
let activeEventSource = null;
let activeLeadsES = null;
let currentOutreachLead = null;
let outreachLang = currentLang;

const $ = (id) => document.getElementById(id);

const I18N = {
  de: {
    subtitle: "Website-Check & Lösungs-Agent für lokale Betriebe · DACH & Google Maps",
    debugLogs: "Debug-Logs",
    tabAudit: "Eine Website prüfen",
    tabLeads: "Lokale Kunden finden (Ort + Branche)",
    demoLabel: "1-Klick Live-Demo:",
    urlLabel: "Website-Adresse (URL)",
    bizLabel: "Firmenname",
    forMaps: "(für Google Maps)",
    bizPlaceholder: "z. B. Café Sperl",
    cityLabel: "Ort / PLZ",
    optional: "(optional)",
    cityPlaceholder: "z. B. 4150 Rohrbach",
    checkBtn: "Website prüfen",
    manualMapsSummary: "Google-Maps-Daten manuell eingeben (optional — für Abgleich ohne Apify)",
    mmNamePh: "Firmenname auf Google Maps",
    mmAddrPh: "Adresse (z. B. Hauptplatz 1, 4150 Rohrbach)",
    mmPhonePh: "Telefon (z. B. +43 7289 ...)",
    mmHoursPh: "Öffnungszeiten (z. B. Mo–Fr: 09:00–18:00)",
    mmWebPh: "Website-URL auf Maps",
    liveProgress: "Live-Fortschritt",
    summaryTitle: "Website-Gesundheit im Überblick",
    reportCreatorTitle: "Berichts-Ersteller (fertig zum Versenden an Kunden & Partner)",
    reportCreatorSub: "Erstelle einen leicht verständlichen Bericht für den Betriebsinhaber oder eine vollständige Übergabe für den Web-Entwickler.",
    partnerNamePh: "Optional: Dein Name / Firma (Fußzeile)",
    partnerEmailPh: "Optional: Deine E-Mail",
    partnerPhonePh: "Optional: Deine Telefonnummer",
    ownerTag: "Für Betriebsinhaber",
    ownerReportTitle: "Inhaber-Bericht (ohne IT-Fachsprache)",
    ownerReportDesc: "Klare Gesamtbewertung, was gut läuft vs. was aktuell Kunden kostet, und eine einfache Prioritätenliste.",
    techTag: "Für Web-Entwickler",
    techReportTitle: "Techniker-Bericht (Agentur-Übergabe)",
    techReportDesc: "Geprüfte URLs, HTTP-Status, fehlende Tags, Google-Maps-Abgleich und fertige HTML-/JSON-LD-Codebausteine.",
    openPdfBtn: "Druckansicht / PDF öffnen",
    dlMdBtn: ".md herunterladen",
    matchTitle: "Unternehmensdaten-Abgleich (Google Maps vs. Website)",
    colDetail: "Angabe",
    colMaps: "Google Maps / Eintrag",
    colSite: "Auf Website",
    colStatus: "Abgleich",
    colNote: "Hinweis",
    issuesTitle: "Was verbessert werden sollte (priorisiert)",
    issuesSub: "Nach Kunden- und Rechtswirkung sortiert — oberste Punkte zuerst beheben.",
    showTechWording: "Technische Details anzeigen",
    patchesTitle: "Fertige Code-Lösungen (für Website / Entwickler)",
    copyPatchBtn: "Aktive Lösung kopieren",
    patchTabHead: "Google- & WhatsApp-Tags",
    patchTabJsonLd: "Google- & KI-Visitenkarte",
    patchTabDach: "Rechts-Checkliste",
    patchTabCta: "Handy-Anrufbutton HTML",
    leadsHeading: "Lokale Betriebe mit Website-Potenzial finden",
    leadsSub: "Gib Ort/PLZ und Branche ein (funktioniert in ganz Österreich/DACH live über OpenStreetMap, Olostep oder Apify). Betriebe mit dem größten Bedarf stehen ganz oben.",
    quickBranches: "Branchen-Auswahl:",
    leadLocLabel: "Ort / PLZ / Stadt",
    leadLocPh: "z. B. 4150 Rohrbach, Ulrichsberg 4161, 1020 Wien",
    leadBranchLabel: "Branche",
    leadBranchPh: "z. B. Restaurants, Installateur, Friseur",
    leadLimitLabel: "Anzahl Betriebe",
    findLeadsBtn: "Betriebe suchen & prüfen",
    leadsProgTitle: "Live-Fortschritt Kundensuche",
    outreachNote: "Nur Entwurf — bitte prüfen und selbst aus dem eigenen E-Mail-Programm oder per Telefon senden.",
    closeBtn: "Schließen",
    emailSubjectLbl: "E-Mail-Betreff",
    emailDraftLbl: "E-Mail-Entwurf",
    callScriptLbl: "30-Sekunden-Telefon-Einstieg",
    copyBtn: "Kopieren",
    copied: "Kopiert!",
    logsTitle: "Server Debug-Logs (letzte 50, bereinigt)",
    logsSub: "API-Keys und Tokens werden automatisch unkenntlich gemacht.",
    refreshBtn: "Aktualisieren",
    copyLogsBtn: "Logs kopieren",
    branches: ["Restaurants", "Installateur", "Friseur", "Zahnarzt", "Autowerkstatt", "Cafés"],
    gradeWord: "Note",
    pagesChecked: "Seite(n) geprüft",
    itemsWord: "Punkt(e)",
    noIssues: "Keine Probleme gefunden — sehr gut!",
    addrLbl: "Adresse",
    phoneLbl: "Telefon",
    webLbl: "Website",
    notListed: "Nicht angegeben",
    topProblems: "Wichtigste gefundene Probleme:",
    openFullAudit: "Vollen Check & Berichte öffnen",
    outreachBtn: "E-Mail & Telefon-Skript",
    running: "Läuft...",
    done: "Fertig",
    searching: "Suche & prüfe...",
    foundLeads: (n, s) => `${n} Betrieb(e) geprüft (${s}s)`,
    sourceWord: "Quelle",
  },
  en: {
    subtitle: "Local Business Website Health & Fix Agent · DACH & Google Maps",
    debugLogs: "Debug Logs",
    tabAudit: "Audit One Website",
    tabLeads: "Find Local Leads (City + Branch)",
    demoLabel: "1-Click Live Demo:",
    urlLabel: "Website Address (URL)",
    bizLabel: "Business Name",
    forMaps: "(for Google Maps)",
    bizPlaceholder: "e.g. Café Sperl",
    cityLabel: "City / Postal Code",
    optional: "(optional)",
    cityPlaceholder: "e.g. 4150 Rohrbach",
    checkBtn: "Check Website",
    manualMapsSummary: "Enter Google Maps info manually (optional — test Business Info Match without Apify)",
    mmNamePh: "Google Maps Name",
    mmAddrPh: "Address (e.g. Hauptplatz 1, 4150 Rohrbach)",
    mmPhonePh: "Phone (e.g. +43 7289 ...)",
    mmHoursPh: "Opening Hours (e.g. Mo–Fr: 09:00–18:00)",
    mmWebPh: "Website URL on Maps",
    liveProgress: "Live Progress",
    summaryTitle: "Website Health Summary",
    reportCreatorTitle: "Report Creator (Ready to Send to Customer or Partner)",
    reportCreatorSub: "Generate a plain-language report for the business owner or a full technical handoff for a web developer.",
    partnerNamePh: "Optional: Your Name / Agency (footer)",
    partnerEmailPh: "Optional: Your Email",
    partnerPhonePh: "Optional: Your Phone",
    ownerTag: "For Business Owners",
    ownerReportTitle: "Owner Report (Non-IT Friendly)",
    ownerReportDesc: "Clear health score, what's working vs. what's costing customers right now, and a simple 'Do This First' list.",
    techTag: "For Web Developers",
    techReportTitle: "Technician Report (Agency Handoff)",
    techReportDesc: "Crawled URLs, HTTP statuses, exact missing tags, Google Maps NAP diff, and copy-ready HTML / JSON-LD fix snippets.",
    openPdfBtn: "Open Printable / PDF",
    dlMdBtn: "Download .md",
    matchTitle: "Business Info Match (Google Maps vs. Website)",
    colDetail: "Detail",
    colMaps: "Google Maps / Listing",
    colSite: "On Website",
    colStatus: "Match",
    colNote: "Note",
    issuesTitle: "What Needs Fixing (Prioritized)",
    issuesSub: "Sorted by customer and legal impact — fix top items first.",
    showTechWording: "Show technical wording",
    patchesTitle: "Ready-to-Paste Fixes (For Website / Developer)",
    copyPatchBtn: "Copy Active Fix",
    patchTabHead: "Google & Social Tags",
    patchTabJsonLd: "Google & AI Business Card",
    patchTabDach: "Legal Checklist",
    patchTabCta: "Mobile Call Button HTML",
    leadsHeading: "Find Local Businesses With Weak Websites",
    leadsSub: "Enter any town/postal code and branch (works live across Austria/DACH via OpenStreetMap, Olostep, or Apify). Biggest opportunities appear at the top.",
    quickBranches: "Quick Branches:",
    leadLocLabel: "City / Town / Postal Code",
    leadLocPh: "e.g. 4150 Rohrbach, Ulrichsberg 4161, 1020 Wien",
    leadBranchLabel: "Business Branch",
    leadBranchPh: "e.g. Restaurants, Plumbers, Hair Salons",
    leadLimitLabel: "Businesses to Check",
    findLeadsBtn: "Find & Audit Leads",
    leadsProgTitle: "Live Lead Discovery Progress",
    outreachNote: "Draft only — review and send manually from your own email or phone.",
    closeBtn: "Close",
    emailSubjectLbl: "Email Subject",
    emailDraftLbl: "Cold Email Draft",
    callScriptLbl: "30-Second Cold Call Opener",
    copyBtn: "Copy",
    copied: "Copied!",
    logsTitle: "Server Debug Logs (Last 50, Sanitized)",
    logsSub: "API keys and tokens are automatically redacted.",
    refreshBtn: "Refresh",
    copyLogsBtn: "Copy Logs",
    branches: ["Restaurants", "Installateur / Plumbers", "Hair Salons", "Dentists", "Auto Repair", "Cafes"],
    gradeWord: "Grade",
    pagesChecked: "page(s) checked",
    itemsWord: "item(s)",
    noIssues: "No issues found — great job!",
    addrLbl: "Address",
    phoneLbl: "Phone",
    webLbl: "Website",
    notListed: "Not listed",
    topProblems: "Top Problems Found:",
    openFullAudit: "Open Full Audit & Reports",
    outreachBtn: "Cold Email & Call Script",
    running: "Checking...",
    done: "Complete",
    searching: "Searching & Auditing...",
    foundLeads: (n, s) => `Found ${n} lead(s) (${s}s)`,
    sourceWord: "Source",
  },
};

function t(key) {
  return I18N[currentLang][key];
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function applyUiLanguage() {
  document.documentElement.lang = currentLang;
  $("langDeBtn").classList.toggle("active", currentLang === "de");
  $("langEnBtn").classList.toggle("active", currentLang === "en");

  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const k = el.dataset.i18n;
    if (typeof I18N[currentLang][k] === "string") {
      el.textContent = I18N[currentLang][k];
    }
  });
  document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    const k = el.dataset.i18nPlaceholder;
    if (typeof I18N[currentLang][k] === "string") {
      el.placeholder = I18N[currentLang][k];
    }
  });

  // Render localized quick branch chips
  $("branchChips").innerHTML = I18N[currentLang].branches
    .map((b) => `<button type="button" class="btn-preset" data-branch="${escapeHtml(b)}">${escapeHtml(b)}</button>`)
    .join("");

  outreachLang = currentLang;
  document.querySelectorAll("#outreachLangTabs .tab").forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.lang === outreachLang);
  });

  if (latestResult) renderResult(latestResult);
  if (latestLeadsResponse) renderLeads(latestLeadsResponse);
}

function setLanguage(lang) {
  currentLang = lang === "en" ? "en" : "de";
  localStorage.setItem("lokalcheck_lang", currentLang);
  applyUiLanguage();
}

function switchMode(mode) {
  const isAudit = mode === "audit";
  $("modeAuditBtn").classList.toggle("active", isAudit);
  $("modeLeadsBtn").classList.toggle("active", !isAudit);
  $("auditModeView").classList.toggle("hidden", !isAudit);
  $("leadsModeView").classList.toggle("hidden", isAudit);
}

async function init() {
  applyUiLanguage();
  try {
    const [healthRes, presetRes] = await Promise.all([
      fetch("/api/health").then((r) => r.json()),
      fetch("/api/presets").then((r) => r.json()),
    ]);

    const pills = [
      ["Grok", healthRes.providers?.grok],
      ["Olostep", healthRes.providers?.olostep],
      ["Apify", healthRes.providers?.apify],
      ["OSM", true],
    ];
    $("providerPills").innerHTML = pills
      .map(([name, on]) => `<span class="pill ${on ? "on" : ""}">${name}: ${on ? "Live" : "Off"}</span>`)
      .join("");

    const presets = presetRes.presets || [];
    $("presetButtons").innerHTML = presets
      .map(
        (p) =>
          `<button type="button" class="btn-preset" data-id="${escapeHtml(p.id)}" title="${escapeHtml(p.subtitle)}">${escapeHtml(p.label)}</button>`
      )
      .join("");

    $("presetButtons").addEventListener("click", (e) => {
      const btn = e.target.closest(".btn-preset");
      if (!btn) return;
      const preset = presets.find((p) => p.id === btn.dataset.id);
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
  ["mmName", "mmAddress", "mmPhone", "mmHours", "mmWebsite"].forEach((id) => {
    $(id).value = "";
  });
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

function appendStep(listEl, step) {
  const li = document.createElement("li");
  li.className = "step-item";
  li.innerHTML = `
    <span class="step-dot ${escapeHtml(step.status || "running")}"></span>
    <span>${escapeHtml(step.message)}</span>
    ${step.durationMs !== undefined ? `<span class="step-ms">${step.durationMs} ms</span>` : ""}
  `;
  listEl.appendChild(li);
}

// =========================================================================
// TAB 1: SINGLE WEBSITE AUDIT
// =========================================================================
function startAudit() {
  const url = $("urlInput").value.trim();
  if (!url) return;

  if (activeEventSource) {
    activeEventSource.close();
    activeEventSource = null;
  }

  $("errorBanner").classList.add("hidden");
  $("resultsArea").classList.add("hidden");
  $("stepsCard").classList.remove("hidden");
  $("stepFeed").innerHTML = "";
  $("runStatusBadge").textContent = t("running");
  $("runStatusBadge").className = "status-pill running";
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

  es.addEventListener("step", (ev) => {
    appendStep($("stepFeed"), JSON.parse(ev.data));
  });

  es.addEventListener("result", (ev) => {
    const data = JSON.parse(ev.data);
    latestResult = data;
    es.close();
    activeEventSource = null;
    $("runBtn").disabled = false;
    $("runStatusBadge").textContent = t("done");
    $("runStatusBadge").className = "status-pill done";
    renderResult(data);
  });

  es.addEventListener("error", (ev) => {
    let msg = currentLang === "de" ? "Prüfung fehlgeschlagen. Bitte prüfen, ob die Website erreichbar ist." : "Could not complete check. Make sure the website URL is reachable.";
    if (ev.data) {
      try { msg = JSON.parse(ev.data).error || msg; } catch {}
    }
    es.close();
    activeEventSource = null;
    $("runBtn").disabled = false;
    $("runStatusBadge").textContent = "Error";
    $("errorBanner").textContent = msg;
    $("errorBanner").classList.remove("hidden");
  });
}

function barClass(score) {
  if (score >= 75) return "bar-good";
  if (score >= 50) return "bar-mid";
  return "bar-bad";
}

function renderIssues() {
  if (!latestResult) return;
  const showTech = $("techDetailsToggle").checked;
  const issues = latestResult.audit.issues;
  $("issueCountBadge").textContent = `${issues.length} ${t("itemsWord")}`;
  if (issues.length === 0) {
    $("issuesList").innerHTML = `<p class="muted-note">${escapeHtml(t("noIssues"))}</p>`;
    return;
  }
  $("issuesList").innerHTML = issues
    .map((iss) => {
      const title = showTech ? iss.title : iss.ownerTitle || iss.title;
      const exp = showTech ? iss.explanation : iss.ownerExplanation || iss.explanation;
      return `
        <div class="issue-item sev-${escapeHtml(iss.severity)}">
          <div class="issue-head">
            <span class="sev-tag">${escapeHtml(iss.severity)}</span>
            <span class="issue-title">${escapeHtml(title)}</span>
          </div>
          <p class="issue-exp">${escapeHtml(exp)}</p>
          ${showTech ? `<p class="issue-impact"><strong>Impact:</strong> ${escapeHtml(iss.impact)}</p>` : ""}
        </div>
      `;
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

  $("execSummary").textContent = fixes.executiveSummary;
  $("fixGenBadge").textContent =
    fixes.generator === "grok" ? `Grok AI (${fixes.model})` : "LokalCheck Engine";

  $("categoryBars").innerHTML = audit.categories
    .map(
      (c) => `
      <div class="cat-box">
        <div class="cat-top">
          <span>${escapeHtml(c.label)}</span>
          <span>${c.score}/100</span>
        </div>
        <div class="bar-track">
          <div class="bar-fill ${barClass(c.score)}" style="width:${c.score}%"></div>
        </div>
      </div>
    `
    )
    .join("");

  $("mapsStatusBadge").textContent = maps.status === "live" ? "Live Google Maps" : maps.status;
  $("mapsNote").textContent =
    maps.note ||
    (maps.rating ? `Rating: ${maps.rating}★ (${maps.reviewCount || 0})` : `Query: ${maps.query}`);

  $("napTableBody").innerHTML = audit.napDiff
    .map(
      (r) => `
      <tr>
        <td><strong>${escapeHtml(r.field)}</strong></td>
        <td>${escapeHtml(r.mapsValue || "—")}</td>
        <td>${escapeHtml(r.websiteValue || "—")}</td>
        <td><span class="diff-badge diff-${escapeHtml(r.status)}">${escapeHtml(r.status.replace(/_/g, " "))}</span></td>
        <td>${escapeHtml(r.detail)}</td>
      </tr>
    `
    )
    .join("");

  renderIssues();
  $("dachDisclaimer").textContent = audit.dachDisclaimer;
  renderActivePatch();
}

function getActivePatchText() {
  if (!latestResult) return "";
  const f = latestResult.fixes;
  if (activeTab === "head") return f.headSeoSnippet;
  if (activeTab === "jsonld") return f.localBusinessJsonLd;
  if (activeTab === "cta") return f.contactCtaHtml;
  return f.dachChecklist.map((d) => `[${d.status.toUpperCase()}] ${d.item}: ${d.detail}`).join("\n");
}

function renderActivePatch() {
  if (!latestResult) return;
  if (activeTab === "dach") {
    $("patchCodeWrap").classList.add("hidden");
    $("dachChecklistWrap").classList.remove("hidden");
    $("dachChecklistWrap").innerHTML = latestResult.fixes.dachChecklist
      .map((d) => {
        const icon = d.status === "ok" ? "✓" : d.status === "missing" ? "✕" : "!";
        return `
          <div class="check-row">
            <span class="check-icon check-${escapeHtml(d.status)}">${icon}</span>
            <div>
              <strong>${escapeHtml(d.item)}</strong>
              <div class="muted-note">${escapeHtml(d.detail)}</div>
            </div>
          </div>
        `;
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
    if (res.ok) {
      const data = await res.json();
      return data.reports;
    }
  } catch {}
  return latestResult.reports;
}

function openPrintableHtml(htmlContent) {
  const win = window.open("", "_blank");
  if (!win) {
    downloadFile(htmlContent, "lokalcheck-report.html", "text/html;charset=utf-8");
    return;
  }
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

// =========================================================================
// TAB 2: LOCAL LEAD FINDER
// =========================================================================
function startLeadDiscovery() {
  const location = $("leadLocationInput").value.trim();
  const branch = $("leadBranchInput").value.trim();
  const limit = $("leadLimitSelect").value;
  if (!location || !branch) return;

  if (activeLeadsES) {
    activeLeadsES.close();
    activeLeadsES = null;
  }

  $("leadsErrorBanner").classList.add("hidden");
  $("leadsResultsSection").classList.add("hidden");
  $("leadsProgressCard").classList.remove("hidden");
  $("leadsProgressFeed").innerHTML = "";
  $("leadsStatusBadge").textContent = t("searching");
  $("leadsStatusBadge").className = "status-pill running";
  $("findLeadsBtn").disabled = true;

  const params = new URLSearchParams({ location, branch, limit, lang: currentLang });
  const es = new EventSource(`/api/leads/stream?${params.toString()}`);
  activeLeadsES = es;

  es.addEventListener("progress", (ev) => {
    const data = JSON.parse(ev.data);
    appendStep($("leadsProgressFeed"), { status: "running", message: data.message });
  });

  es.addEventListener("result", (ev) => {
    const data = JSON.parse(ev.data);
    latestLeadsResponse = data;
    latestLeads = data.leads || [];
    es.close();
    activeLeadsES = null;
    $("findLeadsBtn").disabled = false;
    $("leadsStatusBadge").textContent = t("foundLeads")(latestLeads.length, Math.max(1, Math.round(data.durationMs / 1000)));
    $("leadsStatusBadge").className = "status-pill done";
    appendStep($("leadsProgressFeed"), {
      status: latestLeads.length ? "done" : "warn",
      message: data.sourceNote,
      durationMs: data.durationMs,
    });
    renderLeads(data);
  });

  es.addEventListener("error", (ev) => {
    let msg = currentLang === "de" ? "Kundensuche fehlgeschlagen." : "Lead discovery failed.";
    if (ev.data) {
      try { msg = JSON.parse(ev.data).error || msg; } catch {}
    }
    es.close();
    activeLeadsES = null;
    $("findLeadsBtn").disabled = false;
    $("leadsStatusBadge").textContent = "Error";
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
  $("leadsSourceNote").textContent = data.sourceNote;
  $("leadsCountBadge").textContent = `${t("sourceWord")}: ${data.source} · ${data.leads.length}`;

  if (!data.leads.length) {
    $("leadsGrid").innerHTML = `<div class="card"><p class="muted-note">${escapeHtml(data.sourceNote)}</p></div>`;
    return;
  }

  $("leadsGrid").innerHTML = data.leads
    .map((lead, idx) => {
      const telHref = lead.phone ? lead.phone.replace(/[^+\d]/g, "") : "";
      return `
        <article class="lead-card">
          <div class="lead-top">
            <div>
              <h3 class="lead-name">${idx + 1}. ${escapeHtml(lead.name)}</h3>
              <div class="lead-branch">${escapeHtml(lead.branch)}${lead.rating ? ` · ${lead.rating}★ (${lead.reviewCount || 0})` : ""}</div>
            </div>
            <span class="lead-score-pill ${leadScoreClass(lead.overallScore)}">${lead.overallScore}/100</span>
          </div>

          <div class="lead-details">
            <div><strong>${escapeHtml(t("addrLbl"))}:</strong> ${escapeHtml(lead.address || t("notListed"))}</div>
            <div><strong>${escapeHtml(t("phoneLbl"))}:</strong> ${lead.phone ? `<a href="tel:${escapeHtml(telHref)}">${escapeHtml(lead.phone)}</a>` : escapeHtml(t("notListed"))}</div>
            <div><strong>${escapeHtml(t("webLbl"))}:</strong> ${lead.website ? `<a href="${escapeHtml(lead.website)}" target="_blank" rel="noopener">${escapeHtml(lead.website)}</a>` : "—"}</div>
          </div>

          <div class="lead-issues">
            <strong>${escapeHtml(t("topProblems"))}</strong>
            <ul>
              ${lead.topIssues.length
                ? lead.topIssues.map((i) => `<li>${escapeHtml(i.title)}</li>`).join("")
                : `<li>${escapeHtml(t("noIssues"))}</li>`}
            </ul>
          </div>

          <div class="lead-actions">
            <button type="button" class="btn-primary-sm" data-open-lead="${escapeHtml(lead.id)}" ${lead.fullAudit ? "" : "disabled"}>
              ${escapeHtml(t("openFullAudit"))}
            </button>
            <button type="button" class="btn-secondary" data-outreach-lead="${escapeHtml(lead.id)}">
              ${escapeHtml(t("outreachBtn"))}
            </button>
          </div>
        </article>
      `;
    })
    .join("");
}

function openOutreachModal(lead) {
  currentOutreachLead = lead;
  outreachLang = currentLang;
  document.querySelectorAll("#outreachLangTabs .tab").forEach((tab) => {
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
    if (!data.logs || data.logs.length === 0) {
      $("debugLogsPre").textContent = "No server logs yet.";
      return;
    }
    $("debugLogsPre").textContent = data.logs
      .map((l) => `[${l.timestamp}] [${l.level}] [${l.scope}] ${l.message}`)
      .join("\n");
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

// Event wiring
$("langDeBtn").addEventListener("click", () => setLanguage("de"));
$("langEnBtn").addEventListener("click", () => setLanguage("en"));
$("modeAuditBtn").addEventListener("click", () => switchMode("audit"));
$("modeLeadsBtn").addEventListener("click", () => switchMode("leads"));

$("auditForm").addEventListener("submit", (e) => {
  e.preventDefault();
  startAudit();
});

$("leadsForm").addEventListener("submit", (e) => {
  e.preventDefault();
  startLeadDiscovery();
});

$("branchChips").addEventListener("click", (e) => {
  const btn = e.target.closest(".btn-preset");
  if (!btn) return;
  $("leadBranchInput").value = btn.dataset.branch;
});

$("techDetailsToggle").addEventListener("change", renderIssues);

$("patchTabs").addEventListener("click", (e) => {
  const btn = e.target.closest(".tab");
  if (!btn) return;
  activeTab = btn.dataset.tab;
  document.querySelectorAll("#patchTabs .tab").forEach((tEl) => tEl.classList.toggle("active", tEl === btn));
  renderActivePatch();
});

$("copyActivePatchBtn").addEventListener("click", () => {
  const txt = getActivePatchText();
  if (txt) void copyText(txt, $("copyActivePatchBtn"));
});

$("openOwnerHtmlBtn").addEventListener("click", async () => {
  const r = await getFreshReports();
  if (r) openPrintableHtml(r.ownerHtml);
});

$("dlOwnerMdBtn").addEventListener("click", async () => {
  const r = await getFreshReports();
  if (!r || !latestResult) return;
  const host = new URL(latestResult.url).hostname.replace(/[^a-z0-9.-]/gi, "_");
  downloadFile(r.ownerMarkdown, `lokalcheck-inhaber-${host}.md`, "text/markdown;charset=utf-8");
});

$("openTechHtmlBtn").addEventListener("click", async () => {
  const r = await getFreshReports();
  if (r) openPrintableHtml(r.technicianHtml);
});

$("dlTechMdBtn").addEventListener("click", async () => {
  const r = await getFreshReports();
  if (!r || !latestResult) return;
  const host = new URL(latestResult.url).hostname.replace(/[^a-z0-9.-]/gi, "_");
  downloadFile(r.technicianMarkdown, `lokalcheck-techniker-${host}.md`, "text/markdown;charset=utf-8");
});

$("leadsGrid").addEventListener("click", (e) => {
  const openBtn = e.target.closest("[data-open-lead]");
  if (openBtn) {
    const lead = latestLeads.find((l) => l.id === openBtn.dataset.openLead);
    if (lead?.fullAudit) {
      latestResult = lead.fullAudit;
      $("urlInput").value = lead.website || "";
      $("businessInput").value = lead.name || "";
      $("stepsCard").classList.add("hidden");
      switchMode("audit");
      renderResult(lead.fullAudit);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    return;
  }
  const outreachBtn = e.target.closest("[data-outreach-lead]");
  if (outreachBtn) {
    const lead = latestLeads.find((l) => l.id === outreachBtn.dataset.outreachLead);
    if (lead) openOutreachModal(lead);
  }
});

$("outreachLangTabs").addEventListener("click", (e) => {
  const btn = e.target.closest(".tab");
  if (!btn) return;
  outreachLang = btn.dataset.lang;
  document.querySelectorAll("#outreachLangTabs .tab").forEach((tEl) => tEl.classList.toggle("active", tEl === btn));
  renderOutreachContent();
});

$("copySubjectBtn").addEventListener("click", () => void copyText($("outreachSubject").textContent, $("copySubjectBtn")));
$("copyEmailBtn").addEventListener("click", () => void copyText($("outreachEmail").textContent, $("copyEmailBtn")));
$("copyCallBtn").addEventListener("click", () => void copyText($("outreachCall").textContent, $("copyCallBtn")));

$("openLogsBtn").addEventListener("click", () => {
  $("logsModal").classList.remove("hidden");
  void loadDebugLogs();
});
$("refreshLogsBtn").addEventListener("click", () => void loadDebugLogs());
$("copyLogsBtn").addEventListener("click", () => void copyText($("debugLogsPre").textContent, $("copyLogsBtn")));

document.addEventListener("click", (e) => {
  const closeTarget = e.target.closest("[data-close]");
  if (closeTarget) {
    $(closeTarget.dataset.close).classList.add("hidden");
  }
});

init();
