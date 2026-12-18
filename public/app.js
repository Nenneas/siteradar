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

// ---- Settings & History (localStorage only) ----
const SETTINGS_KEY = "siteradar_settings";
const HISTORY_KEY = "siteradar_history";
const HISTORY_MAX = 30;
const FOCUS_OPTIONS = [
  { id: "impressum", de: "Impressum", en: "Impressum / Legal Notice" },
  { id: "privacy", de: "DSGVO / Datenschutz", en: "GDPR / Privacy" },
  { id: "mobile", de: "Mobil-Anrufe / Mobile CTA", en: "Mobile Calls / Mobile CTA" },
  { id: "maps", de: "Google Maps NAP", en: "Google Maps NAP" },
  { id: "cve", de: "Software-Veraltung & CVEs", en: "Outdated Software & CVEs" },
  { id: "seo", de: "SEO & KI-Sichtbarkeit", en: "SEO & AI Visibility" },
];
function loadSettings() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") || {}; } catch { s = {}; }
  return {
    focus: Array.isArray(s.focus) ? s.focus.filter((f) => FOCUS_OPTIONS.some((o) => o.id === f)) : [],
    demoMode: Boolean(s.demoMode),
  };
}
let settings = loadSettings();
function saveSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch {}
}
let historyEntries = [];
try { historyEntries = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]") || []; } catch { historyEntries = []; }
if (!Array.isArray(historyEntries)) historyEntries = [];

// ---- Agent chat state ----
let agentThread = [];
let agentAuditId = null;
let agentBusy = false;
let agentCollapsed = false;
let activeAuditAbort = null;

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
    tabHistory: "Verlauf",
    tabSettings: "Einstellungen",
    auditHeroTitle: "Website in Sekunden auf Kunden- & Rechts-Lücken prüfen",
    auditHeroSub: "Live-Check für Impressum, DSGVO, Google Maps, KI-Sichtbarkeit, Mobilfreundlichkeit & passive Sicherheits-Updates.",
    demoLabel: "Live-Demo:",
    urlLabel: "Website-URL oder Firmenname",
    urlPh: "Website-URL oder Firmenname (z.B. mfjs.at oder Café Central Wien)",
    urlHint: "Tipp: Du kannst auch nur einen Firmennamen eingeben — SiteRadar sucht die Website automatisch.",
    websiteSummaryTitle: "Website-Zusammenfassung",
    modeResearchNoSite: "Recherche-Audit · keine Website gefunden",
    modeResearchUnreachable: "Recherche-Audit · Website nicht erreichbar",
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
    agentTitle: "SiteRadar Agent",
    agentIdle: "Bereit",
    agentRunning: "Arbeitet live…",
    agentDone: "Fertig — frag mich etwas",
    agentCollapse: "Einklappen",
    agentExpand: "Ausklappen",
    agentOpen: "SiteRadar Agent öffnen",
    agentWorking: "Agent arbeitet…",
    agentThinking: "Agent denkt nach…",
    agentInputPh: "Frag den Agenten, z. B. „Was ist der wichtigste Fix zuerst?“",
    agentSend: "Senden",
    agentWelcome: "Hallo! Ich bin dein SiteRadar Agent. Starte eine Website-Prüfung — ich erkläre dir live jeden Schritt und schlage danach die nächsten Schritte vor.",
    agentNextSteps: "Meine Vorschläge für die nächsten Schritte:",
    agentError: "Der Agent konnte gerade nicht antworten.",
    agentLegalOpened: "Ich habe die Code-Fixes mit der Rechts-Checkliste geöffnet. Dort siehst du genau, welche Pflichtangaben fehlen und was ergänzt werden muss.",
    agentPdfOpened: "Ich öffne den Inhaber-Report in der Druckansicht. Im Druckdialog einfach „Als PDF speichern“ wählen.",
    agentFixesOpened: "Hier sind die fertigen Techniker-Fixes zum Kopieren.",
    agentLeadsOpened: (c) => c ? "Ich habe den Kundenfinder für " + c + " vorbereitet. Klicke auf „Betriebe finden“." : "Ich habe den Kundenfinder geöffnet.",
    modeGrok: "Grok",
    modeFallback: "SiteRadar Engine",
    focusBadge: "Fokus",
    activeFocusLbl: "Aktiver Fokus:",
    historyTitle: "Verlauf",
    historySub: "Alle Website-Prüfungen und Kundensuchen dieses Browsers — ein Klick öffnet das gespeicherte Ergebnis samt Agent-Chat, ohne neue API-Aufrufe.",
    clearHistoryBtn: "Gesamten Verlauf löschen",
    clearHistoryConfirm: "Gesamten Verlauf wirklich löschen?",
    historyEmpty: "Noch kein Verlauf. Starte eine Website-Prüfung oder Kundensuche.",
    historyAudit: "Website-Prüfung",
    historyLeads: "Kundensuche",
    alreadyChecked: "bereits geprüft",
    alreadySearched: "bereits gesucht",
    openFromHistory: "Aus Verlauf öffnen",
    deleteEntry: "Eintrag löschen",
    restoredNote: "Aus dem Verlauf geladen (ohne neue API-Aufrufe).",
    entriesWord: "Einträge",
    problemsWord: "Probleme",
    businessesWord: "Betriebe",
    avgScoreWord: "Ø Score",
    settingsTitle: "Einstellungen",
    settingsSub: "Tool-Status, Such- & Audit-Fokus und allgemeine Optionen. Alles wird nur lokal in diesem Browser gespeichert.",
    toolStatusTitle: "Tool-Status",
    toolStatusSub: "Prüft, ob die API-Keys gesetzt sind. Schlüsselwerte werden nie angezeigt oder übertragen.",
    checkStatusBtn: "Status prüfen",
    checkingStatus: "Prüfe…",
    configuredLbl: "Konfiguriert",
    missingLbl: "Fehlt",
    validLbl: "gültig",
    invalidLbl: "ungültig",
    unknownLbl: "nicht prüfbar",
    modelLbl: "Modell",
    toolGrokDesc: "KI-Zusammenfassung, Fixes & Agent-Chat (ohne Key: SiteRadar-Fallback)",
    toolApifyDesc: "Live Google-Maps-Abgleich & Crawler",
    toolOlostepDesc: "Crawler-Anbieter",
    toolOsmDesc: "Kostenlose Live-Kundensuche (immer aktiv)",
    toolLangfuseDesc: "Optionales Tracing",
    statusCheckedAt: "Zuletzt geprüft:",
    statusFailed: "Status konnte nicht geladen werden.",
    focusTitle: "Such- & Audit-Fokus",
    focusSub: "Ausgewählte Themen werden bei Audits priorisiert & hervorgehoben, steuern die nächsten Schritte des Agenten und filtern Kundensuchen.",
    generalTitle: "Allgemein",
    langSettingLbl: "Sprache",
    langSettingSub: "Synchron mit dem DE | EN Umschalter oben.",
    demoModeLbl: "Demo-Modus",
    demoModeSub: "Schneller, stabiler Demo-Ablauf: direkter Crawl und gespeicherter Google-Maps-Demo-Eintrag statt externer Anbieter-Aufrufe.",
    settingsSaved: "Änderungen werden automatisch gespeichert.",
    agentDecisionTag: "Agent-Entscheidung",
    contactCardTitle: "Ansprechpartner & Kontakt",
    breakdownTitle: "Score-Aufschlüsselung & dynamische Kriterien",
    breakdownSub: "Gewichtungen passen sich automatisch an den Website-Typ an (Summe immer 100 %).",
    simulateFixBtn: "Fix anwenden & Score simulieren",
    simBadge: "Vorher / Nachher Simulation",
    copyFixBtn: "Fix-Code kopieren",
    bdColCat: "Kategorie",
    bdColWeight: "Gewicht",
    bdColRaw: "Rohpunkte",
    bdColContrib: "Beitrag",
    bdColStatus: "Status",
    dynamicCriteriaTitle: "Dynamisch abgeleitete Website-Kriterien",
    quickSetupLbl: "Quick-Setup Assistent",
    quickSetupSub: "Rolle, Standard-Region, Absender und Funktions-Check in 30 Sekunden neu einrichten.",
    openQuickSetupBtn: "Quick-Setup starten",
    qsTitle: "Willkommen bei SiteRadar",
    qsSubtitle: "Kurze Einrichtung in 3 Schritten — jederzeit überspringbar.",
    qsSkip: "Überspringen",
    qsStep1Lbl: "Fokus",
    qsStep2Lbl: "Region & Absender",
    qsStep3Lbl: "Funktions-Check",
    qsRoleQ: "Wofür nutzt du SiteRadar hauptsächlich?",
    qsRoleAgency: "Agentur / Freelancer",
    qsRoleAgencySub: "Kunden finden & verständliche Berichte versenden",
    qsRoleOwner: "Eigene Website prüfen",
    qsRoleOwnerSub: "Einfache Inhaber-Sicht ohne IT-Fachchinesisch",
    qsRoleTech: "Technik / IT-Check",
    qsRoleTechSub: "Fokus auf Code-Fixes, SEO & Sicherheits-Hinweise",
    qsLangSub: "Gilt für Oberfläche, Agent-Chat und Berichte.",
    qsCityLbl: "Deine Standard-Region / Ort (für den Kundenfinder)",
    qsCityPh: "z. B. Wien, Linz oder 4150 Rohrbach",
    qsBranchesLbl: "Typische Zielbranchen (optional)",
    qsSenderNameLbl: "Absender-Name / Studio (optional)",
    qsSenderNamePh: "z. B. Northforest Studio",
    qsSenderEmailLbl: "E-Mail oder Website (optional)",
    qsSenderEmailPh: "z. B. hallo@studio.at",
    qsCheckQ: "Schneller Funktions-Check",
    qsStatusHint: "Läuft auch ohne Zusatz-Keys sofort — für volle Live-Daten Keys in den Einstellungen hinterlegen.",
    qsDemoSub: "Schneller, stabiler Ablauf für Live-Präsentationen.",
    qsBack: "Zurück",
    qsNext: "Weiter",
    qsFinish: "Fertig & loslegen",
  },
  en: {
    subtitle: "Local Website Intelligence & Fix Agent",
    debugLogs: "Debug Log",
    tabAudit: "Audit Website",
    tabLeads: "Find Leads",
    tabHistory: "History",
    tabSettings: "Settings",
    auditHeroTitle: "Audit any local business website in seconds",
    auditHeroSub: "Live check for DACH legal compliance, Google Maps match, AI search readiness, mobile usability & passive security updates.",
    demoLabel: "Live Demo:",
    urlLabel: "Website URL or business name",
    urlPh: "Website URL or business name (e.g. mfjs.at or Café Central Wien)",
    urlHint: "Tip: you can enter just a business name — SiteRadar finds the website automatically.",
    websiteSummaryTitle: "Website Summary",
    modeResearchNoSite: "Research audit · no website found",
    modeResearchUnreachable: "Research audit · website unreachable",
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
    agentTitle: "SiteRadar Agent",
    agentIdle: "Ready",
    agentRunning: "Working live…",
    agentDone: "Done — ask me anything",
    agentCollapse: "Collapse",
    agentExpand: "Expand",
    agentOpen: "Open SiteRadar Agent",
    agentWorking: "Agent is working…",
    agentThinking: "Agent is thinking…",
    agentInputPh: "Ask the agent, e.g. “What is the most important fix first?”",
    agentSend: "Send",
    agentWelcome: "Hi! I'm your SiteRadar Agent. Start a website audit — I'll explain every step live and then suggest next steps.",
    agentNextSteps: "My suggestions for next steps:",
    agentError: "The agent could not reply right now.",
    agentLegalOpened: "I opened the Code Fixes with the legal checklist. There you can see exactly which required details are missing and what to add.",
    agentPdfOpened: "Opening the Owner Report in print view. In the print dialog choose “Save as PDF”.",
    agentFixesOpened: "Here are the copy-ready technician fixes.",
    agentLeadsOpened: (c) => c ? "I prepared the Lead Finder for " + c + ". Click “Find & Audit Leads”." : "I opened the Lead Finder.",
    modeGrok: "Grok",
    modeFallback: "SiteRadar Engine",
    focusBadge: "Focus",
    activeFocusLbl: "Active focus:",
    historyTitle: "History",
    historySub: "All website audits and lead searches in this browser — one click reopens the saved result including its Agent Chat, without new API calls.",
    clearHistoryBtn: "Clear all history",
    clearHistoryConfirm: "Really clear the entire history?",
    historyEmpty: "No history yet. Start a website audit or lead search.",
    historyAudit: "Website Audit",
    historyLeads: "Lead Search",
    alreadyChecked: "already checked",
    alreadySearched: "already searched",
    openFromHistory: "Open from history",
    deleteEntry: "Delete entry",
    restoredNote: "Loaded from history (no new API calls).",
    entriesWord: "entries",
    problemsWord: "issues",
    businessesWord: "businesses",
    avgScoreWord: "avg score",
    settingsTitle: "Settings",
    settingsSub: "Tool status, search & audit focus and general options. Everything is stored locally in this browser only.",
    toolStatusTitle: "Tool Status",
    toolStatusSub: "Checks whether the API keys are set. Key values are never displayed or transmitted.",
    checkStatusBtn: "Check status",
    checkingStatus: "Checking…",
    configuredLbl: "Configured",
    missingLbl: "Missing",
    validLbl: "valid",
    invalidLbl: "invalid",
    unknownLbl: "not verifiable",
    modelLbl: "Model",
    toolGrokDesc: "AI summary, fixes & Agent Chat (without key: SiteRadar fallback)",
    toolApifyDesc: "Live Google Maps match & crawler",
    toolOlostepDesc: "Crawler provider",
    toolOsmDesc: "Free live lead discovery (always on)",
    toolLangfuseDesc: "Optional tracing",
    statusCheckedAt: "Last checked:",
    statusFailed: "Could not load status.",
    focusTitle: "Search & Audit Focus",
    focusSub: "Selected topics are prioritized & highlighted in audits, drive the agent's next steps, and filter lead searches.",
    generalTitle: "General",
    langSettingLbl: "Language",
    langSettingSub: "Synced with the DE | EN toggle above.",
    demoModeLbl: "Demo Mode",
    demoModeSub: "Fast, stable demo flow: direct crawl and preset Google Maps snapshot instead of external provider calls.",
    settingsSaved: "Changes are saved automatically.",
    agentDecisionTag: "Agent Decision",
    contactCardTitle: "Contact & Owner",
    breakdownTitle: "Score Breakdown & Dynamic Criteria",
    breakdownSub: "Weights adapt automatically to the detected site type (always summing to 100%).",
    simulateFixBtn: "Simulate fix & new score",
    simBadge: "Before / After Simulation",
    copyFixBtn: "Copy fix code",
    bdColCat: "Category",
    bdColWeight: "Weight",
    bdColRaw: "Raw Score",
    bdColContrib: "Contribution",
    bdColStatus: "Status",
    dynamicCriteriaTitle: "Dynamically Derived Website Criteria",
    quickSetupLbl: "Quick-Setup Wizard",
    quickSetupSub: "Reconfigure role, default region, report sender, and feature check in 30 seconds.",
    openQuickSetupBtn: "Launch Quick-Setup",
    qsTitle: "Welcome to SiteRadar",
    qsSubtitle: "Quick 3-step setup — skippable anytime.",
    qsSkip: "Skip",
    qsStep1Lbl: "Focus",
    qsStep2Lbl: "Region & Sender",
    qsStep3Lbl: "Feature Check",
    qsRoleQ: "How will you mainly use SiteRadar?",
    qsRoleAgency: "Agency / Freelancer",
    qsRoleAgencySub: "Find clients & share clear owner reports",
    qsRoleOwner: "Check my own website",
    qsRoleOwnerSub: "Plain-language owner view without IT jargon",
    qsRoleTech: "Tech / IT Check",
    qsRoleTechSub: "Focus on code fixes, SEO & security advisories",
    qsLangSub: "Applies to UI, Agent Chat, and reports.",
    qsCityLbl: "Your default region / city (prefills Lead Finder)",
    qsCityPh: "e.g. Vienna, Linz or 4150 Rohrbach",
    qsBranchesLbl: "Typical target industries (optional)",
    qsSenderNameLbl: "Sender name / studio (optional)",
    qsSenderNamePh: "e.g. Northforest Studio",
    qsSenderEmailLbl: "Email or website (optional)",
    qsSenderEmailPh: "e.g. hello@studio.com",
    qsCheckQ: "Quick Feature Check",
    qsStatusHint: "Works immediately even without extra keys — add keys in Settings for full live data.",
    qsDemoSub: "Fast, stable flow for live stage demos.",
    qsBack: "Back",
    qsNext: "Next",
    qsFinish: "Finish & start",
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
  renderSettings();
  renderHistory();
  renderAgentThread();
  updateAuditHistoryHint();
  updateLeadHistoryHint();
}

function switchMode(mode) {
  const views = { audit: "auditModeView", leads: "leadsModeView", history: "historyModeView", settings: "settingsModeView" };
  const btns = { audit: "modeAuditBtn", leads: "modeLeadsBtn", history: "modeHistoryBtn", settings: "modeSettingsBtn" };
  if (!views[mode]) mode = "audit";
  for (const k of Object.keys(views)) {
    $(btns[k]).classList.toggle("active", k === mode);
    $(views[k]).classList.toggle("hidden", k !== mode);
  }
  if (mode === "history") renderHistory();
  if (mode === "settings") { renderSettings(); void loadToolStatus(false); }
  if (mode === "audit") updateAuditHistoryHint();
  if (mode === "leads") updateLeadHistoryHint();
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
  renderSettings();
  renderAgentThread();
  updateAuditHistoryHint();
  updateLeadHistoryHint();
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
  const focusMap = { impressum: ["impressum"], privacy: ["privacy"], mobile: ["tel", "mobile"], maps: ["maps"] };
  for (const f of settings.focus) {
    for (const m of focusMap[f] || []) {
      if (!prefs.mustHaveIssues.includes(m)) prefs.mustHaveIssues.push(m);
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

async function readSseStream(response, handlers) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  const dispatch = (block) => {
    let event = "message";
    const dataLines = [];
    for (const raw of block.split("\n")) {
      const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
    }
    if (!dataLines.length) return;
    let data;
    try { data = JSON.parse(dataLines.join("\n")); } catch { return; }
    if (handlers[event]) handlers[event](data);
  };
  const sep = () => {
    const i1 = buf.indexOf("\n\n");
    const i2 = buf.indexOf("\r\n\r\n");
    if (i1 === -1) return i2 === -1 ? null : [i2, 4];
    if (i2 === -1 || i1 <= i2) return [i1, 2];
    return [i2, 4];
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let hit;
    while ((hit = sep())) {
      dispatch(buf.slice(0, hit[0]));
      buf = buf.slice(hit[0] + hit[1]);
    }
  }
  if (buf.trim()) dispatch(buf);
}

function startAudit() {
  const url = $("urlInput").value.trim();
  if (!url) return;
  if (activeEventSource) { activeEventSource.close(); activeEventSource = null; }
  if (activeAuditAbort) { activeAuditAbort.abort(); activeAuditAbort = null; }

  $("errorBanner").classList.add("hidden");
  $("resultsArea").classList.add("hidden");
  $("stepsCard").classList.remove("hidden");
  $("stepFeed").innerHTML = "";
  $("runStatusBadge").textContent = t("running");
  $("runStatusBadge").className = "badge badge-info";
  $("runBtn").disabled = true;

  const biz = $("businessInput").value.trim();
  const city = $("cityInput").value.trim();
  const manual = collectManualMaps();
  const body = { url, lang: currentLang, focus: settings.focus, demoMode: settings.demoMode };
  if (biz) body.businessName = biz;
  if (city) body.city = city;
  if (manual) body.manualMaps = manual;

  resetAgentThread();
  resetToolCalls();
  if ($("auditWorkspace")) $("auditWorkspace").classList.add("split-active");
  if ($("simResultBox")) $("simResultBox").classList.add("hidden");
  showAgentPanel();
  setAgentStatus("running");
  setAgentTyping(true, t("agentWorking"));

  const fail = (msg) => {
    $("runBtn").disabled = false;
    $("runStatusBadge").textContent = "Error";
    $("runStatusBadge").className = "badge badge-red";
    $("errorBanner").textContent = msg;
    $("errorBanner").classList.remove("hidden");
    setAgentTyping(false);
    setAgentStatus("idle");
    pushAgentMessage({ role: "agent", kind: "error", text: msg });
  };

  const controller = new AbortController();
  activeAuditAbort = controller;
  let gotResult = false;
  let streamError = null;

  (async () => {
    try {
      const res = await fetch("/api/audit/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        let msg = "";
        try { msg = (await res.json()).error || ""; } catch {}
        throw new Error(msg || `HTTP ${res.status}`);
      }
      await readSseStream(res, {
        step: (step) => { appendStep($("stepFeed"), step); upsertToolCallCard(step); },
        narration: (n) => {
          pushAgentMessage({ role: "agent", kind: "narration", status: n.status, text: n.message, timestamp: n.timestamp });
        },
        result: (data) => {
          gotResult = true;
          latestResult = data;
          $("runBtn").disabled = false;
          $("runStatusBadge").textContent = t("done");
          $("runStatusBadge").className = "badge badge-green";
          renderResult(latestResult);
          finishAgentForResult(latestResult);
          saveAuditToHistory(latestResult, { url, businessName: biz, city });
        },
        error: (data) => { streamError = data?.error || null; },
      });
      if (!gotResult) {
        fail(streamError || (currentLang === "de" ? "Prüfung fehlgeschlagen. Website erreichbar?" : "Audit failed. Check if the URL is reachable."));
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      if (!gotResult) fail((err && err.message && !/^HTTP|^Failed to fetch/.test(err.message)) ? err.message : (currentLang === "de" ? "Prüfung fehlgeschlagen. Website erreichbar?" : "Audit failed. Check if the URL is reachable."));
    } finally {
      if (activeAuditAbort === controller) activeAuditAbort = null;
    }
  })();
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
  const focusIds = latestResult.focusIssueIds || [];
  const focusActive = (latestResult.focus || []).length > 0;
  $("issuesList").innerHTML = issues
    .map((iss) => {
      const title = showTech ? iss.title : iss.ownerTitle || iss.title;
      const exp = showTech ? iss.explanation : iss.ownerExplanation || iss.explanation;
      const isFocus = focusActive && (focusIds.includes(iss.id) || (latestResult.focus || []).some((f) => focusMatchesIssue(iss, f)));
      return `
        <div class="issue-item sev-${esc(iss.severity)}${isFocus ? " focus-hit" : ""}">
          <div class="issue-head">
            <span class="sev-tag">${esc(iss.severity)}</span>
          <span class="issue-title">${esc(title)}</span>
          ${isFocus ? `<span class="focus-tag">${esc(t("focusBadge"))}</span>` : ""}
          ${iss.pointDeduction ? `<span class="point-deduction-pill">-${iss.pointDeduction} ${currentLang === "de" ? "Pkt." : "pts"}</span>` : ""}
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
  const wsText = data.websiteSummary || (fixes && fixes.websiteSummary) || "";
  const wsCard = $("websiteSummaryCard");
  if (wsCard) {
    wsCard.classList.toggle("hidden", !wsText);
    $("websiteSummaryText").textContent = wsText;
    const mode = crawl.researchMode || (data.inputResolution && data.inputResolution.mode);
    const badge = $("auditModeBadge");
    if (mode === "no-website" || mode === "research-no-website") {
      badge.textContent = t("modeResearchNoSite");
      badge.classList.remove("hidden");
    } else if (mode === "unreachable" || mode === "research-unreachable") {
      badge.textContent = t("modeResearchUnreachable");
      badge.classList.remove("hidden");
    } else {
      badge.classList.add("hidden");
    }
  }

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

  if ($("auditWorkspace")) $("auditWorkspace").classList.add("split-active");
  if (Array.isArray(data.steps) && data.steps.length && $("agentToolCalls") && !$("agentToolCalls").children.length) {
    data.steps.forEach((st) => upsertToolCallCard(st));
  }
  renderAgentDecisionAndBreakdown(data);
  renderContactCard(data);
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
    saveLeadsToHistory(latestLeadsResponse, { location, branch });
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
$("modeHistoryBtn").addEventListener("click", () => switchMode("history"));
$("modeSettingsBtn").addEventListener("click", () => switchMode("settings"));

// Agent chat
$("agentToggleBtn").addEventListener("click", () => setAgentCollapsed(!agentCollapsed));
$("agentReopenBtn").addEventListener("click", () => { agentCollapsed = false; showAgentPanel(); });
$("agentChatForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const v = $("agentChatInput").value;
  $("agentChatInput").value = "";
  void sendAgentMessage(v);
});
$("agentActions").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-agent-action]");
  if (!btn) return;
  const actions = $("agentActions")._actions || [];
  handleAgentAction(actions[Number(btn.dataset.agentAction)]);
  updateHistoryAgentThread();
});

// History
$("historyList").addEventListener("click", (e) => {
  const del = e.target.closest("[data-history-delete]");
  if (del) {
    historyEntries = historyEntries.filter((x) => x.id !== del.dataset.historyDelete);
    persistHistory();
    renderHistory();
    updateAuditHistoryHint();
    updateLeadHistoryHint();
    return;
  }
  const open = e.target.closest("[data-history-open]");
  if (open) openHistoryEntry(open.dataset.historyOpen);
});
$("historyList").addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  const open = e.target.closest("[data-history-open]");
  if (open && !e.target.closest("[data-history-delete]")) openHistoryEntry(open.dataset.historyOpen);
});
$("clearHistoryBtn").addEventListener("click", () => {
  if (!historyEntries.length || !confirm(t("clearHistoryConfirm"))) return;
  historyEntries = [];
  persistHistory();
  renderHistory();
  updateAuditHistoryHint();
  updateLeadHistoryHint();
});
document.addEventListener("click", (e) => {
  const open = e.target.closest(".history-hint [data-history-open]");
  if (open) openHistoryEntry(open.dataset.historyOpen);
});
$("urlInput").addEventListener("input", updateAuditHistoryHint);
$("leadLocationInput").addEventListener("input", updateLeadHistoryHint);
$("leadBranchInput").addEventListener("input", updateLeadHistoryHint);

// Settings
$("focusOptions").addEventListener("change", (e) => {
  const cb = e.target.closest("[data-focus]");
  if (!cb) return;
  const f = cb.dataset.focus;
  settings.focus = cb.checked ? [...settings.focus.filter((x) => x !== f), f] : settings.focus.filter((x) => x !== f);
  saveSettings();
  renderSettings();
});
$("demoModeToggle").addEventListener("change", (e) => { settings.demoMode = e.target.checked; saveSettings(); });
$("settingsLangDe").addEventListener("click", () => setLanguage("de"));
$("settingsLangEn").addEventListener("click", () => setLanguage("en"));
$("checkStatusBtn").addEventListener("click", () => void loadToolStatus(true));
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
      resetAgentThread();
      finishAgentForResult(lead.fullAudit);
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


// =====================================================================
// SiteRadar Agent Chat
// =====================================================================

function fmtTime(iso) {
  const d = iso ? new Date(iso) : new Date();
  return d.toLocaleTimeString(currentLang === "de" ? "de-AT" : "en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function showAgentPanel() {
  $("agentPanel").classList.remove("hidden");
  $("agentReopenBtn").classList.add("hidden");
  setAgentCollapsed(agentCollapsed);
}

function setAgentCollapsed(collapsed) {
  agentCollapsed = collapsed;
  $("agentBody").classList.toggle("hidden", collapsed);
  $("agentPanel").classList.toggle("collapsed", collapsed);
  $("agentToggleBtn").textContent = collapsed ? t("agentExpand") : t("agentCollapse");
  $("agentToggleBtn").setAttribute("aria-expanded", String(!collapsed));
}

function setAgentStatus(state) {
  const el = $("agentStatusText");
  el.textContent = state === "running" ? t("agentRunning") : state === "done" ? t("agentDone") : t("agentIdle");
  el.className = "agent-status " + state;
}

function setAgentTyping(on, text) {
  $("agentTyping").classList.toggle("hidden", !on);
  if (text) $("agentTypingText").textContent = text;
  if (on) scrollAgent();
}

function scrollAgent() {
  const box = $("agentMessages");
  box.scrollTop = box.scrollHeight;
}

function resetAgentThread() {
  agentThread = [];
  agentAuditId = null;
  $("agentActions").classList.add("hidden");
  $("agentActions").innerHTML = "";
  $("agentModeBadge").classList.add("hidden");
  renderAgentThread();
}

function pushAgentMessage(msg) {
  agentThread.push({ timestamp: new Date().toISOString(), ...msg });
  renderAgentThread();
}

function renderAgentActions(actions) {
  const box = $("agentActions");
  if (!actions || !actions.length) {
    box.classList.add("hidden");
    box.innerHTML = "";
    return;
  }
  box.classList.remove("hidden");
  box.innerHTML = actions
    .map((a, i) => '<button type="button" class="agent-chip" data-agent-action="' + i + '">' + esc(a.label) + "</button>")
    .join("");
  box.dataset.count = String(actions.length);
  box._actions = actions;
}

function renderAgentThread() {
  const box = $("agentMessages");
  if (!box) return;
  if (!agentThread.length) {
    box.innerHTML = '<div class="agent-msg agent"><div class="agent-bubble">' + esc(t("agentWelcome")) + "</div></div>";
    return;
  }
  box.innerHTML = agentThread
    .map((m) => {
      const who = m.role === "user" ? "user" : "agent";
      const cls = [who, m.kind === "narration" ? "narration" : "", m.kind === "summary" ? "summary" : "", m.kind === "error" ? "error" : "", m.status === "warn" ? "warn" : ""].filter(Boolean).join(" ");
      const icon = m.kind === "narration" ? '<span class="narr-dot ' + esc(m.status || "done") + '"></span>' : "";
      return '<div class="agent-msg ' + cls + '"><div class="agent-bubble">' + icon + '<span class="agent-text">' + esc(m.text) + "</span>" +
        '<span class="agent-time">' + esc(fmtTime(m.timestamp)) + (m.mode ? " · " + esc(m.mode === "grok" ? t("modeGrok") : t("modeFallback")) : "") + "</span></div></div>";
    })
    .join("");
  scrollAgent();
}

function finishAgentForResult(result, restored) {
  agentAuditId = result.auditId || result.runId || null;
  setAgentTyping(false);
  setAgentStatus("done");
  if (restored) pushAgentMessage({ role: "agent", kind: "narration", status: "done", text: t("restoredNote") });
  const summary = result.agentSummary || (result.fixes && result.fixes.executiveSummary) || "";
  pushAgentMessage({ role: "agent", kind: "summary", text: summary + "\n\n" + t("agentNextSteps") });
  renderAgentActions(result.nextSteps || []);
  showAgentPanel();
}

async function sendAgentMessage(message) {
  const text = String(message || "").trim();
  if (!text || agentBusy) return;
  showAgentPanel();
  pushAgentMessage({ role: "user", text });
  agentBusy = true;
  $("agentSendBtn").disabled = true;
  setAgentTyping(true, t("agentThinking"));
  try {
    const payload = { message: text, lang: currentLang, focus: settings.focus };
    if (agentAuditId) payload.auditId = agentAuditId;
    if (latestResult) {
      payload.auditContext = {
        runId: latestResult.runId,
        url: latestResult.url,
        lang: latestResult.lang,
        crawl: { rootUrl: latestResult.crawl.rootUrl, pages: [], provider: latestResult.crawl.provider },
        maps: latestResult.maps,
        audit: latestResult.audit,
        fixes: latestResult.fixes,
        city: latestResult.city,
        businessName: latestResult.businessName,
        focus: latestResult.focus,
      };
    }
    const res = await fetch("/api/agent/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    pushAgentMessage({ role: "agent", kind: "reply", text: data.reply || "", mode: data.mode });
    if (data.auditId) agentAuditId = data.auditId;
    if (data.suggestedActions && data.suggestedActions.length) renderAgentActions(data.suggestedActions);
    const badge = $("agentModeBadge");
    badge.textContent = data.mode === "grok" ? t("modeGrok") + (data.model ? " · " + data.model : "") : t("modeFallback");
    badge.className = "badge " + (data.mode === "grok" ? "badge-indigo" : "");
  } catch {
    pushAgentMessage({ role: "agent", kind: "error", text: t("agentError") });
  } finally {
    agentBusy = false;
    $("agentSendBtn").disabled = false;
    setAgentTyping(false);
    updateHistoryAgentThread();
  }
}

function openLegalFixes() {
  switchAuditSubTab("fixes");
  activePatchTab = "dach";
  document.querySelectorAll("#patchTabs .pill-tab").forEach((tEl) => tEl.classList.toggle("active", tEl.dataset.tab === "dach"));
  renderActivePatch();
  $("subtab-fixes").scrollIntoView({ behavior: "smooth", block: "start" });
}

async function printOwnerReport() {
  const r = await getFreshReports();
  if (r) openPrintableHtml(r.ownerHtml);
}

function handleAgentAction(action) {
  if (!action) return;
  switch (action.id) {
    case "legal_fix":
      openLegalFixes();
      pushAgentMessage({ role: "agent", kind: "reply", text: t("agentLegalOpened") });
      void sendAgentMessage(currentLang === "de" ? "Welche Pflichtangaben fehlen im Impressum?" : "Which legal details are missing in the Impressum?");
      return;
    case "owner_pdf":
      pushAgentMessage({ role: "agent", kind: "reply", text: t("agentPdfOpened") });
      void printOwnerReport();
      return;
    case "simulate_fix":
      runFixSimulation();
      if ($("scoreBreakdownCard")) $("scoreBreakdownCard").scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    case "tech_fixes":
      switchAuditSubTab("fixes");
      $("subtab-fixes").scrollIntoView({ behavior: "smooth", block: "start" });
      pushAgentMessage({ role: "agent", kind: "reply", text: t("agentFixesOpened") });
      return;
    case "find_similar": {
      switchMode("leads");
      if (action.city) $("leadLocationInput").value = action.city;
      else if (latestResult && latestResult.city) $("leadLocationInput").value = latestResult.city;
      updateLeadHistoryHint();
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    default:
      void sendAgentMessage(action.prompt || action.label);
  }
}

// =====================================================================
// History (localStorage)
// =====================================================================

function persistHistory() {
  historyEntries = historyEntries.slice(0, HISTORY_MAX);
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(historyEntries));
      return;
    } catch {
      // Quota exceeded: drop cached lead full audits first, then oldest entries
      const withFull = historyEntries.find((e) => e.type === "leads" && e.result && (e.result.allLeads || []).some((l) => l.fullAudit));
      if (withFull) {
        (withFull.result.allLeads || []).forEach((l) => { delete l.fullAudit; });
        (withFull.result.leads || []).forEach((l) => { delete l.fullAudit; });
      } else if (historyEntries.length > 1) {
        historyEntries.pop();
      } else {
        return;
      }
    }
  }
}

function normUrlKey(u) {
  return String(u || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/+$/, "");
}

function normTextKey(s) {
  return String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
}

function issueLabel(i) {
  return currentLang === "de" ? i.ownerTitle || i.title : i.title;
}

function saveAuditToHistory(result, meta) {
  const issues = result.audit.issues || [];
  const entry = {
    id: "a_" + (result.runId || Date.now()),
    type: "audit",
    timestamp: new Date().toISOString(),
    url: result.url || meta.url,
    businessName: meta.businessName || result.businessName || "",
    city: meta.city || result.city || "",
    score: result.audit.overallScore,
    grade: result.audit.grade,
    issueCount: issues.length,
    topIssues: issues.slice(0, 3).map((i) => ({ de: i.ownerTitle || i.title, en: i.title })),
    result,
    agentThread: agentThread.slice(),
  };
  historyEntries = [entry, ...historyEntries.filter((e) => e.id !== entry.id)];
  persistHistory();
  updateAuditHistoryHint();
}

function saveLeadsToHistory(data, meta) {
  const list = data.leads || [];
  const avg = list.length ? Math.round(list.reduce((s, l) => s + (l.overallScore || 0), 0) / list.length) : null;
  const entry = {
    id: "l_" + (data.runId || Date.now()),
    type: "leads",
    timestamp: new Date().toISOString(),
    location: meta.location,
    branch: meta.branch,
    score: avg,
    leadCount: list.length,
    totalAudited: data.totalAudited,
    source: data.source,
    result: data,
  };
  historyEntries = [entry, ...historyEntries.filter((e) => e.id !== entry.id)];
  persistHistory();
  updateLeadHistoryHint();
}

function updateHistoryAgentThread() {
  if (!latestResult) return;
  const id = "a_" + latestResult.runId;
  const e = historyEntries.find((x) => x.id === id);
  if (e) {
    e.agentThread = agentThread.slice();
    persistHistory();
  }
}

function fmtHistoryTime(iso) {
  const d = new Date(iso);
  const locale = currentLang === "de" ? "de-AT" : "en-GB";
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const time = d.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
  return sameDay ? time : d.toLocaleDateString(locale, { day: "2-digit", month: "2-digit" }) + " " + time;
}

function hostOf(u) {
  try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u || ""; }
}

function historyPreview(e) {
  if (e.type === "audit") {
    const tops = (e.topIssues || []).map((x) => x[currentLang] || x.de).filter(Boolean);
    return "Score " + e.score + "/100 · " + e.issueCount + " " + t("problemsWord") + (tops.length ? ": " + tops.join(", ") : "");
  }
  return e.leadCount + " " + t("businessesWord") + " · " + e.branch + " · " + e.location + (e.score !== null && e.score !== undefined ? " · " + t("avgScoreWord") + " " + e.score + "/100" : "");
}

function historyTitle(e) {
  if (e.type === "audit") return (e.businessName ? e.businessName + " · " : "") + hostOf(e.url) + (e.city ? " · " + e.city : "");
  return e.branch + " · " + e.location;
}

function renderHistory() {
  const list = $("historyList");
  if (!list) return;
  const sorted = [...historyEntries].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
  $("historyCountBadge").textContent = sorted.length + " " + t("entriesWord");
  $("historyEmpty").classList.toggle("hidden", sorted.length > 0);
  $("clearHistoryBtn").disabled = !sorted.length;
  list.innerHTML = sorted
    .map((e) => {
      const isAudit = e.type === "audit";
      const scoreCls = e.score === null || e.score === undefined ? "" : e.score < 60 ? "lead-score-hot" : e.score < 78 ? "lead-score-warm" : "lead-score-good";
      return '<div class="history-thread" role="listitem" data-history-open="' + esc(e.id) + '" tabindex="0">' +
        '<div class="history-avatar ' + (isAudit ? "audit" : "leads") + '" aria-hidden="true">' + (isAudit ? "◎" : "⌕") + "</div>" +
        '<div class="history-main">' +
          '<div class="history-top"><span class="history-title">' + esc(historyTitle(e)) + '</span><span class="history-time">' + esc(fmtHistoryTime(e.timestamp)) + "</span></div>" +
          '<div class="history-preview">' + esc(historyPreview(e)) + "</div>" +
          '<div class="history-badges">' +
            '<span class="badge ' + (isAudit ? "badge-info" : "badge-indigo") + '">' + esc(isAudit ? t("historyAudit") : t("historyLeads")) + "</span>" +
            (e.score !== null && e.score !== undefined ? '<span class="lead-score-pill small ' + scoreCls + '">' + e.score + "/100</span>" : "") +
            (isAudit && e.city ? '<span class="info-pill">📍 ' + esc(e.city) + "</span>" : "") +
            (!isAudit ? '<span class="info-pill">📍 ' + esc(e.location) + "</span>" : "") +
            '<span class="checked-badge">✓ ' + esc(isAudit ? t("alreadyChecked") : t("alreadySearched")) + "</span>" +
          "</div>" +
        "</div>" +
        '<button type="button" class="history-delete" data-history-delete="' + esc(e.id) + '" title="' + esc(t("deleteEntry")) + '" aria-label="' + esc(t("deleteEntry")) + '">✕</button>' +
      "</div>";
    })
    .join("");
}

function openHistoryEntry(id) {
  const e = historyEntries.find((x) => x.id === id);
  if (!e) return;
  if (e.type === "audit") {
    latestResult = e.result;
    $("urlInput").value = e.url || latestResult.url || "";
    $("businessInput").value = e.businessName || "";
    $("cityInput").value = e.city || "";
    $("stepsCard").classList.add("hidden");
    $("errorBanner").classList.add("hidden");
    switchMode("audit");
    switchAuditSubTab("overview");
    renderResult(latestResult);
    agentThread = Array.isArray(e.agentThread) ? e.agentThread.slice() : [];
    agentAuditId = latestResult.auditId || latestResult.runId || null;
    renderAgentThread();
    if (!agentThread.length) finishAgentForResult(latestResult, true);
    else {
      setAgentStatus("done");
      renderAgentActions(latestResult.nextSteps || []);
    }
    showAgentPanel();
  } else {
    latestLeadsResponse = e.result;
    showingAllAudited = false;
    $("leadLocationInput").value = e.location || "";
    $("leadBranchInput").value = e.branch || "";
    $("leadsProgressCard").classList.add("hidden");
    $("leadsErrorBanner").classList.add("hidden");
    switchMode("leads");
    renderLeads(latestLeadsResponse);
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function findAuditHistory(url) {
  const key = normUrlKey(url);
  if (!key) return null;
  return historyEntries.find((e) => e.type === "audit" && normUrlKey(e.url) === key) || null;
}

function findLeadHistory(location, branch) {
  const l = normTextKey(location);
  const b = normTextKey(branch);
  if (!l || !b) return null;
  return historyEntries.find((e) => e.type === "leads" && normTextKey(e.location) === l && normTextKey(e.branch) === b) || null;
}

function updateAuditHistoryHint() {
  const el = $("auditHistoryHint");
  if (!el) return;
  const e = findAuditHistory($("urlInput").value);
  el.classList.toggle("hidden", !e);
  if (e) {
    el.innerHTML = '<span class="checked-badge">✓ ' + esc(t("alreadyChecked")) + "</span> " + esc(fmtHistoryTime(e.timestamp)) + " · Score " + e.score + "/100 · " +
      '<button type="button" class="link-btn" data-history-open="' + esc(e.id) + '">' + esc(t("openFromHistory")) + "</button>";
  }
}

function updateLeadHistoryHint() {
  const el = $("leadHistoryHint");
  if (!el) return;
  const e = findLeadHistory($("leadLocationInput").value, $("leadBranchInput").value);
  el.classList.toggle("hidden", !e);
  if (e) {
    el.innerHTML = '<span class="checked-badge">✓ ' + esc(t("alreadySearched")) + "</span> " + esc(fmtHistoryTime(e.timestamp)) + " · " + esc(historyPreview(e)) + " · " +
      '<button type="button" class="link-btn" data-history-open="' + esc(e.id) + '">' + esc(t("openFromHistory")) + "</button>";
  }
}

// =====================================================================
// Settings
// =====================================================================

let lastToolStatus = null;

function renderSettings() {
  const fo = $("focusOptions");
  if (!fo) return;
  fo.innerHTML = FOCUS_OPTIONS.map((o) =>
    '<label class="focus-option ' + (settings.focus.includes(o.id) ? "active" : "") + '"><input type="checkbox" data-focus="' + o.id + '"' + (settings.focus.includes(o.id) ? " checked" : "") + " /><span>" + esc(o[currentLang]) + "</span></label>"
  ).join("");
  $("settingsLangDe").classList.toggle("active", currentLang === "de");
  $("settingsLangEn").classList.toggle("active", currentLang === "en");
  $("demoModeToggle").checked = settings.demoMode;
  if (lastToolStatus) renderToolStatus(lastToolStatus);
  renderFocusIndicator();
}

function renderFocusIndicator() {
  document.querySelectorAll(".focus-indicator").forEach((el) => el.remove());
  if (!settings.focus.length) return;
  const labels = settings.focus.map((f) => (FOCUS_OPTIONS.find((o) => o.id === f) || {})[currentLang]).filter(Boolean).join(", ");
  for (const formId of ["auditForm", "leadsForm"]) {
    const form = $(formId);
    if (!form) continue;
    const div = document.createElement("div");
    div.className = "focus-indicator";
    div.innerHTML = '<span class="tiny-label">' + esc(t("activeFocusLbl")) + "</span> " + esc(labels);
    form.appendChild(div);
  }
}

function renderToolStatus(data) {
  const tools = data.tools || {};
  const rows = [
    ["grok", "Grok (xAI)", t("toolGrokDesc")],
    ["apify", "Apify", t("toolApifyDesc")],
    ["olostep", "Olostep", t("toolOlostepDesc")],
    ["openstreetmap", "OpenStreetMap", t("toolOsmDesc")],
    ["langfuse", "Langfuse", t("toolLangfuseDesc")],
  ];
  $("toolStatusGrid").innerHTML = rows
    .map(([key, name, desc]) => {
      const s = tools[key] || {};
      const ok = Boolean(s.configured);
      const validity = s.validity ? " · " + (s.validity === "valid" ? t("validLbl") : s.validity === "invalid" ? t("invalidLbl") : t("unknownLbl")) : "";
      return '<div class="tool-card ' + (ok ? "ok" : "missing") + '">' +
        '<div class="tool-card-top"><strong>' + esc(name) + '</strong><span class="badge ' + (ok ? "badge-green" : "badge-warn") + '">' + (ok ? "✓ " : "○ ") + esc(ok ? t("configuredLbl") : t("missingLbl")) + esc(validity) + "</span></div>" +
        '<div class="muted">' + esc(desc) + "</div>" +
        (s.envVar ? '<div class="tiny-muted mono">' + esc(s.envVar) + "</div>" : "") +
        (key === "grok" ? '<div class="tiny-muted">' + esc(t("modelLbl")) + ": <strong>" + esc(data.grokModel || s.model || "—") + "</strong></div>" : "") +
      "</div>";
    })
    .join("");
  $("toolStatusNote").textContent = t("statusCheckedAt") + " " + fmtTime(data.timestamp);
}

async function loadToolStatus(verify) {
  const btn = $("checkStatusBtn");
  const prev = btn.textContent;
  btn.disabled = true;
  btn.textContent = t("checkingStatus");
  try {
    const res = await fetch("/api/settings/status" + (verify ? "?verify=1" : ""));
    const data = await res.json();
    lastToolStatus = data;
    renderToolStatus(data);
  } catch {
    $("toolStatusNote").textContent = t("statusFailed");
  } finally {
    btn.disabled = false;
    btn.textContent = prev && prev !== t("checkingStatus") ? t("checkBtn") && prev : t("checkStatusBtn");
    btn.textContent = t("checkStatusBtn");
  }
}

function focusMatchesIssue(issue, f) {
  const id = issue.id || "";
  if (f === "impressum") return id.startsWith("dach-") && !/privacy|fonts|trackers/.test(id);
  if (f === "privacy") return /privacy|google-fonts|trackers/.test(id);
  if (f === "mobile") return /tel-cta|viewport/.test(id);
  if (f === "maps") return issue.category === "maps" || id.startsWith("maps-");
  if (f === "seo") return issue.category === "seo" || issue.category === "a11y";
  return false;
}


// =====================================================================
// Tool-Call Cards, Agent Decision, Contact Card, Breakdown & Simulator
// =====================================================================
const toolCallMap = new Map();

function resetToolCalls() {
  toolCallMap.clear();
  const box = $("agentToolCalls");
  if (box) {
    box.innerHTML = "";
    box.classList.add("hidden");
  }
}

function toolLabelForStep(stepName) {
  const de = currentLang === "de";
  const map = {
    resolve: de ? "URL / Firmen-Auflösung" : "URL / Business Resolve",
    crawl: de ? "Website-Crawl" : "Website Crawl",
    maps: de ? "Google Maps NAP" : "Google Maps NAP",
    classify: de ? "Website-Kontext & Typ" : "Site Context & Type",
    cve: "OSV.dev CVE-Check",
    audit: de ? "Adaptives Scoring" : "Adaptive Scoring",
    fix: de ? "Grok Analyse & Fixes" : "Grok Analysis & Fixes",
    complete: de ? "Bericht bereit" : "Report Ready",
  };
  return map[stepName] || stepName;
}

function upsertToolCallCard(step) {
  const box = $("agentToolCalls");
  if (!box || !step || !step.step || step.step === "complete") return;
  box.classList.remove("hidden");
  let el = toolCallMap.get(step.step);
  if (!el) {
    el = document.createElement("details");
    el.className = "tool-card";
    box.appendChild(el);
    toolCallMap.set(step.step, el);
  }
  const iconHtml =
    step.status === "running"
      ? '<span class="tool-icon-spin" aria-hidden="true"></span>'
      : step.status === "warn"
        ? '<span class="tool-icon-warn" aria-hidden="true">⚠</span>'
        : '<span class="tool-icon-done" aria-hidden="true">✓</span>';
  const durText =
    typeof step.durationMs === "number"
      ? step.durationMs >= 1000
        ? (step.durationMs / 1000).toFixed(1) + "s"
        : step.durationMs + "ms"
      : step.status === "running"
        ? (currentLang === "de" ? "läuft…" : "running…")
        : "";
  const detailText = step.detail ? step.message + "\n" + step.detail : step.message;
  el.innerHTML =
    '<summary><span class="tool-card-left">' +
    iconHtml +
    '<span class="tool-card-msg"><strong>' +
    esc(toolLabelForStep(step.step)) +
    "</strong> · " +
    esc(step.message) +
    '</span></span><span class="tool-card-dur">' +
    esc(durText) +
    '</span></summary><div class="tool-card-detail">' +
    esc(detailText) +
    "</div>";
}

function renderAgentDecisionAndBreakdown(data) {
  const audit = data.audit || {};
  const sp = audit.siteProfile;
  const decCard = $("agentDecisionCard");
  if (decCard) {
    if (sp) {
      decCard.classList.remove("hidden");
      $("siteTypePill").textContent = sp.siteTypeLabel || sp.siteType;
      const rBadge = $("riskLevelBadge");
      const rLabel =
        currentLang === "de"
          ? sp.riskLevel === "high" ? "Risiko: Hoch" : sp.riskLevel === "medium" ? "Risiko: Mittel" : "Risiko: Niedrig"
          : "Risk: " + sp.riskLevel;
      rBadge.textContent = rLabel;
      rBadge.className = "badge " + (sp.riskLevel === "high" ? "badge-red" : sp.riskLevel === "medium" ? "badge-warn" : "badge-green");
      $("industryHintText").textContent = sp.industryHint || "";
      $("agentDecisionText").textContent = sp.agentDecision || sp.riskReason || "";
    } else {
      decCard.classList.add("hidden");
    }
  }

  const bdCard = $("scoreBreakdownCard");
  const bd = audit.scoreBreakdown || [];
  if (bdCard) {
    if (bd.length) {
      bdCard.classList.remove("hidden");
      $("scoreBreakdownBody").innerHTML = bd
        .map((row) => {
          const stLabel =
            row.status === "not_applicable"
              ? (currentLang === "de" ? "0 % nicht relevant" : "0% not applicable")
              : row.status === "dynamic"
                ? (currentLang === "de" ? "dynamisch erstellt" : "dynamically derived")
                : (currentLang === "de" ? "aktiv" : "active");
          const contribText =
            row.status === "not_applicable"
              ? "—"
              : "+" + row.weightedContribution + (currentLang === "de" ? " Pkt." : " pts");
          return (
            "<tr>" +
            '<td><strong>' + esc(row.label) + '</strong><div class="tiny-muted">' + esc(row.reason || "") + "</div></td>" +
            "<td>" + row.weightPercent + "%</td>" +
            "<td>" + (row.status === "not_applicable" ? "—" : row.rawScore + "/100") + "</td>" +
            "<td><strong>" + esc(contribText) + "</strong></td>" +
            '<td><span class="bd-status-pill bd-' + esc(row.status) + '">' + esc(stLabel) + "</span></td>" +
            "</tr>"
          );
        })
        .join("");

      const dyn = audit.dynamicCriteria || [];
      const dynWrap = $("dynamicCriteriaWrap");
      if (dynWrap) {
        dynWrap.classList.toggle("hidden", !dyn.length);
        $("dynamicCriteriaList").innerHTML = dyn
          .map((c) => {
            const st = c.status === "pass" ? "✓ OK" : c.status === "warn" ? "⚠ Warn" : "✕ Fix";
            return (
              '<div class="dyn-card dyn-' + esc(c.status) + '">' +
              '<div class="dyn-card-top"><strong>' + esc(c.title) + '</strong><span class="tiny-muted">' + st + "</span></div>" +
              '<p class="dyn-card-detail">' + esc(c.detail) + "</p>" +
              "</div>"
            );
          })
          .join("");
      }
    } else {
      bdCard.classList.add("hidden");
    }
  }
}

function renderContactCard(data) {
  const body = $("contactInfoBody");
  const badge = $("contactCountBadge");
  if (!body) return;
  const c = (data.audit && data.audit.contacts) || {};
  const emails = c.emails || [];
  const phones = c.phones || [];
  const socials = c.socials || [];
  const count = emails.length + phones.length;
  if (badge) {
    badge.classList.toggle("hidden", count === 0);
    badge.textContent = count + (currentLang === "de" ? " Direktkontakte" : " direct contacts");
  }

  const rows = [];
  if (c.companyOrOwner) {
    rows.push(
      '<div class="contact-row"><div class="contact-row-main"><span class="contact-row-label">' +
        (currentLang === "de" ? "Firma / Ansprechpartner" : "Company / Owner") +
        '</span><span class="contact-row-val"><strong>' +
        esc(c.companyOrOwner) +
        "</strong></span></div></div>"
    );
  }
  emails.slice(0, 2).forEach((e) => {
    rows.push(
      '<div class="contact-row"><div class="contact-row-main"><span class="contact-row-label">E-Mail · ' +
        esc(e.source) +
        '</span><span class="contact-row-val"><a href="mailto:' +
        esc(e.value) +
        '">' +
        esc(e.value) +
        '</a></span></div><button type="button" class="contact-copy-btn" data-copy="' +
        esc(e.value) +
        '">' +
        esc(t("copyBtn")) +
        "</button></div>"
    );
  });
  phones.slice(0, 2).forEach((p) => {
    rows.push(
      '<div class="contact-row"><div class="contact-row-main"><span class="contact-row-label">' +
        (currentLang === "de" ? "Telefon" : "Phone") +
        " · " +
        esc(p.source) +
        '</span><span class="contact-row-val"><a href="tel:' +
        esc(p.value.replace(/[^+0-9]/g, "")) +
        '">' +
        esc(p.value) +
        '</a></span></div><button type="button" class="contact-copy-btn" data-copy="' +
        esc(p.value) +
        '">' +
        esc(t("copyBtn")) +
        "</button></div>"
    );
  });
  if (c.address) {
    rows.push(
      '<div class="contact-row"><div class="contact-row-main"><span class="contact-row-label">' +
        (currentLang === "de" ? "Adresse" : "Address") +
        '</span><span class="contact-row-val">' +
        esc(c.address) +
        "</span></div></div>"
    );
  }

  const pills = [];
  if (c.impressumUrl) pills.push('<a class="contact-link-pill" href="' + esc(c.impressumUrl) + '" target="_blank" rel="noopener">Impressum</a>');
  if (c.contactPageUrl) pills.push('<a class="contact-link-pill" href="' + esc(c.contactPageUrl) + '" target="_blank" rel="noopener">' + (currentLang === "de" ? "Kontaktseite" : "Contact Page") + "</a>");
  socials.slice(0, 4).forEach((s) => {
    pills.push('<a class="contact-link-pill" href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.platform) + "</a>");
  });

  if (!rows.length && !pills.length) {
    body.innerHTML =
      '<p class="muted" style="margin:0;">' +
      (currentLang === "de"
        ? "Keine veröffentlichten Kontaktdaten auf den gecrawlten Seiten gefunden."
        : "No published contact details found on the crawled pages.") +
      "</p>";
  } else {
    body.innerHTML = rows.join("") + (pills.length ? '<div class="contact-links-row">' + pills.join("") + "</div>" : "");
    body.querySelectorAll(".contact-copy-btn").forEach((btn) => {
      btn.addEventListener("click", () => copyText(btn.getAttribute("data-copy") || "", btn));
    });
  }
}

function runFixSimulation() {
  if (!latestResult || !latestResult.audit) return;
  const audit = latestResult.audit;
  const fixes = latestResult.fixes || {};
  const before = audit.overallScore || 0;
  const topIssues = (audit.issues || []).slice(0, 3);
  const gain = Math.min(98 - before, topIssues.reduce((s, i) => s + (i.pointDeduction || 6), 0) || (before < 92 ? 8 : 2));
  const after = Math.min(99, before + Math.max(0, gain));

  const box = $("simResultBox");
  if (!box) return;
  box.classList.remove("hidden");
  $("simScoreJump").textContent = before + " → " + after + "/100 (+" + (after - before) + (currentLang === "de" ? " Pkt.)" : " pts)");
  $("simBarBefore").style.width = before + "%";
  $("simBarAfter").style.width = before + "%";
  requestAnimationFrame(() => {
    $("simBarAfter").style.width = after + "%";
  });

  const fixedNames = topIssues.map((i) => i.ownerTitle || i.title).join(" · ");
  $("simExplanation").textContent =
    currentLang === "de"
      ? "Virtuelle Anwendung der Top-Fixes" + (fixedNames ? " (" + fixedNames + ")" : "") + " hebt den Score sofort auf " + after + "/100:"
      : "Virtually applying the top fixes" + (fixedNames ? " (" + fixedNames + ")" : "") + " lifts the score immediately to " + after + "/100:";
  const snippet = [fixes.headSeoSnippet, fixes.localBusinessJsonLd, fixes.contactCtaHtml].filter(Boolean).join("\n\n");
  $("simFixCode").textContent = snippet || (currentLang === "de" ? "Kein Code-Patch nötig — Seite ist bereits top." : "No code patch needed — site already scores high.");
}

// =====================================================================
// 3-Step Non-Technical Quick-Setup Wizard
// =====================================================================
const SETUP_DONE_KEY = "siteradar_setup_done";
let qsStep = 1;
let qsRole = "agency";
let qsSelectedBranches = [];

const QS_BRANCHES = [
  { id: "restaurant", de: "Restaurants & Cafés", en: "Restaurants & Cafés" },
  { id: "handwerk", de: "Handwerk & Bau", en: "Trades & Crafts" },
  { id: "service", de: "Dienstleister", en: "Local Services" },
  { id: "medical", de: "Arzt / Praxis", en: "Medical / Practice" },
  { id: "shop", de: "Online-Shops", en: "Online Shops" },
  { id: "portfolio", de: "Privat / Portfolio", en: "Personal / Portfolio" },
];

function renderQsBranchChips() {
  const wrap = $("qsBranchChips");
  if (!wrap) return;
  wrap.innerHTML = QS_BRANCHES.map((b) => {
    const active = qsSelectedBranches.includes(b.id);
    return '<button type="button" class="chip-btn' + (active ? " active" : "") + '" aria-pressed="' + (active ? "true" : "false") + '" data-qs-branch="' + b.id + '">' + (active ? "✓ " : "") + esc(currentLang === "de" ? b.de : b.en) + "</button>";
  }).join("");
  wrap.querySelectorAll("[data-qs-branch]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-qs-branch");
      if (qsSelectedBranches.includes(id)) qsSelectedBranches = qsSelectedBranches.filter((x) => x !== id);
      else qsSelectedBranches.push(id);
      renderQsBranchChips();
    });
  });
}

async function renderQsStatusCheck() {
  const list = $("qsStatusList");
  if (!list) return;
  list.innerHTML = '<div class="muted">' + (currentLang === "de" ? "Prüfe aktive Funktionen…" : "Checking active features…") + "</div>";
  try {
    const res = await fetch("/api/settings/status");
    const data = await res.json();
    const s = data.services || {};
    const rows = [
      {
        label: currentLang === "de" ? "KI-Analyse & Empfehlungen (Grok)" : "AI Analysis & Recommendations (Grok)",
        on: Boolean(s.grok && s.grok.configured),
        offText: currentLang === "de" ? "Fallback-Modus aktiv" : "Fallback mode active",
      },
      {
        label: currentLang === "de" ? "Tiefen-Website-Scan (Olostep)" : "Deep Website Scan (Olostep)",
        on: Boolean(s.olostep && s.olostep.configured),
        offText: currentLang === "de" ? "Direkt-Scan aktiv" : "Direct scan active",
      },
      {
        label: currentLang === "de" ? "Google-Maps-Abgleich (Apify)" : "Google Maps Match (Apify)",
        on: Boolean(s.apify && s.apify.configured),
        offText: currentLang === "de" ? "Basis-Modus aktiv" : "Basic mode active",
      },
    ];
    list.innerHTML = rows
      .map(
        (r) =>
          '<div class="qs-status-row"><span>' +
          esc(r.label) +
          '</span><span class="badge ' +
          (r.on ? "badge-green" : "badge-info") +
          '">' +
          esc(r.on ? (currentLang === "de" ? "Aktiv" : "Active") : r.offText) +
          "</span></div>"
      )
      .join("");
  } catch {
    list.innerHTML = '<div class="muted">' + (currentLang === "de" ? "Basis-Modus bereit." : "Basic mode ready.") + "</div>";
  }
}

function showQsStep(step) {
  qsStep = step;
  [1, 2, 3].forEach((n) => {
    const pane = $("qsPane" + n);
    if (pane) pane.classList.toggle("hidden", n !== step);
  });
  document.querySelectorAll("[data-qs-step]").forEach((dot) => {
    dot.classList.toggle("active", Number(dot.getAttribute("data-qs-step")) === step);
  });
  if ($("qsBackBtn")) $("qsBackBtn").classList.toggle("hidden", step === 1);
  if ($("qsNextBtn")) $("qsNextBtn").classList.toggle("hidden", step === 3);
  if ($("qsFinishBtn")) $("qsFinishBtn").classList.toggle("hidden", step !== 3);
  if (step === 3) void renderQsStatusCheck();
}

function openQuickSetup() {
  const modal = $("quickSetupModal");
  if (!modal) return;
  if ($("qsCityInput")) $("qsCityInput").value = settings.defaultCity || "";
  if ($("qsPartnerName")) $("qsPartnerName").value = settings.partnerName || "";
  if ($("qsPartnerEmail")) $("qsPartnerEmail").value = settings.partnerEmail || "";
  if ($("qsDemoToggle")) $("qsDemoToggle").checked = Boolean(settings.demoMode);
  if ($("qsLangDe")) $("qsLangDe").classList.toggle("active", currentLang === "de");
  if ($("qsLangEn")) $("qsLangEn").classList.toggle("active", currentLang === "en");
  renderQsBranchChips();
  showQsStep(1);
  modal.classList.remove("hidden");
}

function closeQuickSetup(markDone) {
  const modal = $("quickSetupModal");
  if (modal) modal.classList.add("hidden");
  if (markDone) {
    try { localStorage.setItem(SETUP_DONE_KEY, "1"); } catch {}
  }
}

function applyQuickSetupAndFinish() {
  // Apply role defaults to settings.focus
  if (qsRole === "agency") settings.focus = ["impressum", "maps", "mobile"];
  else if (qsRole === "owner") settings.focus = ["impressum", "mobile", "seo"];
  else if (qsRole === "tech") settings.focus = ["cve", "seo", "privacy"];

  const cityVal = $("qsCityInput") ? $("qsCityInput").value.trim() : "";
  const pName = $("qsPartnerName") ? $("qsPartnerName").value.trim() : "";
  const pEmail = $("qsPartnerEmail") ? $("qsPartnerEmail").value.trim() : "";
  const demoOn = $("qsDemoToggle") ? $("qsDemoToggle").checked : settings.demoMode;

  settings.defaultCity = cityVal;
  settings.partnerName = pName;
  settings.partnerEmail = pEmail;
  settings.demoMode = demoOn;
  settings.branches = qsSelectedBranches;
  saveSettings();

  if (cityVal && $("leadLocationInput") && !$("leadLocationInput").value.trim()) {
    $("leadLocationInput").value = cityVal;
  }
  if (pName && $("partnerName")) $("partnerName").value = pName;
  if (pEmail && $("partnerEmail")) $("partnerEmail").value = pEmail;
  if ($("demoModeToggle")) $("demoModeToggle").checked = demoOn;
  if ($("techDetailsToggle")) $("techDetailsToggle").checked = qsRole === "tech";

  renderSettings();
  renderFocusIndicator();
  closeQuickSetup(true);
}

function initQuickSetup() {
  if ($("simulateFixBtn")) $("simulateFixBtn").addEventListener("click", runFixSimulation);
  if ($("copySimFixBtn")) $("copySimFixBtn").addEventListener("click", () => copyText($("simFixCode").textContent || "", $("copySimFixBtn")));
  if ($("openQuickSetupBtn")) $("openQuickSetupBtn").addEventListener("click", openQuickSetup);
  if ($("qsSkipBtn")) $("qsSkipBtn").addEventListener("click", () => closeQuickSetup(true));
  if ($("qsBackdrop")) $("qsBackdrop").addEventListener("click", () => closeQuickSetup(true));
  if ($("qsBackBtn")) $("qsBackBtn").addEventListener("click", () => showQsStep(Math.max(1, qsStep - 1)));
  if ($("qsNextBtn")) $("qsNextBtn").addEventListener("click", () => showQsStep(Math.min(3, qsStep + 1)));
  if ($("qsFinishBtn")) $("qsFinishBtn").addEventListener("click", applyQuickSetupAndFinish);

  document.querySelectorAll(".qs-role-card").forEach((card) => {
    card.addEventListener("click", () => {
      qsRole = card.getAttribute("data-role") || "agency";
      document.querySelectorAll(".qs-role-card").forEach((c) => c.classList.toggle("active", c === card));
    });
  });

  if ($("qsLangDe")) $("qsLangDe").addEventListener("click", () => { setLanguage("de"); $("qsLangDe").classList.add("active"); $("qsLangEn").classList.remove("active"); renderQsBranchChips(); });
  if ($("qsLangEn")) $("qsLangEn").addEventListener("click", () => { setLanguage("en"); $("qsLangEn").classList.add("active"); $("qsLangDe").classList.remove("active"); renderQsBranchChips(); });

  // Prefill saved settings into inputs on load
  if (settings.defaultCity && $("leadLocationInput") && !$("leadLocationInput").value.trim()) {
    $("leadLocationInput").value = settings.defaultCity;
  }
  if (settings.partnerName && $("partnerName") && !$("partnerName").value.trim()) {
    $("partnerName").value = settings.partnerName;
  }
  if (settings.partnerEmail && $("partnerEmail") && !$("partnerEmail").value.trim()) {
    $("partnerEmail").value = settings.partnerEmail;
  }

  // Open automatically ONLY on first visit (never blocks if already done/skipped)
  let done = false;
  try { done = localStorage.getItem(SETUP_DONE_KEY) === "1"; } catch {}
  if (!done) openQuickSetup();
}

init();
initQuickSetup();
