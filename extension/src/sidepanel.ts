/**
 * SiteRadar Side Panel UI.
 * Reads the active Chrome tab, streams POST <backend>/api/audit/stream (SSE) and
 * offers the interactive agent chat (POST <backend>/api/agent/chat).
 */

type Lang = "de" | "en";
type Status = "running" | "done" | "warn" | "error";

interface ActiveTabInfo {
  tabId: number | null;
  url: string;
  title: string;
  auditable: boolean;
}

interface AgentAction {
  id: string;
  label: string;
  prompt?: string;
  city?: string;
  branch?: string;
}

interface AuditIssue {
  id: string;
  category: string;
  severity: "critical" | "high" | "medium";
  title: string;
  explanation: string;
  impact?: string;
  ownerTitle?: string;
  ownerExplanation?: string;
  evidence?: string;
}

interface CategoryScore {
  key: string;
  label: string;
  technicalLabel?: string;
  score: number;
  summary?: string;
}

interface WebsiteSummaryLike {
  text?: string;
  summary?: string;
  source?: string;
}

interface FullAuditResponse {
  runId: string;
  auditId?: string;
  auditedAt?: string;
  lang?: Lang;
  url: string;
  crawl?: { rootUrl?: string; pages?: { role?: string; title?: string; metaDescription?: string }[] };
  maps?: { name?: string; status?: string };
  audit: {
    overallScore: number;
    grade: string;
    categories: CategoryScore[];
    issues: AuditIssue[];
    siteProfile?: { siteType: string; siteTypeLabel: string; riskLevel: string; agentDecision: string };
    scoreBreakdown?: Array<{ key: string; label: string; weightPercent: number; rawScore: number; weightedContribution: number; status: string }>;
    contacts?: { companyOrOwner?: string; emails?: Array<{ value: string; source: string }>; phones?: Array<{ value: string; source: string }>; address?: string };
  };
  fixes?: {
    executiveSummary?: string;
    websiteSummary?: string;
    headSeoSnippet?: string;
    localBusinessJsonLd?: string;
    contactCtaHtml?: string;
    markdownReport?: string;
  };
  reports?: { ownerHtml?: string; technicianHtml?: string };
  agentSummary?: string;
  nextSteps?: AgentAction[];
  focusIssueIds?: string[];
  city?: string;
  businessName?: string;
  websiteSummary?: string | WebsiteSummaryLike;
  summary?: string | WebsiteSummaryLike;
  siteSummary?: string | WebsiteSummaryLike;
  research?: { summary?: string } | null;
  mode?: string;
  inputResolution?: unknown;
}

interface AgentChatResponse {
  reply: string;
  suggestedActions?: AgentAction[];
  mode?: string;
  model?: string;
  auditId?: string;
}

interface NarrationEvent {
  phase?: string;
  status?: Status;
  message: string;
  timestamp?: string;
}

interface StepEvent {
  step?: string;
  status?: Status;
  message: string;
  timestamp?: string;
  durationMs?: number;
}

// ---------------------------------------------------------------- i18n
const I18N: Record<Lang, Record<string, string>> = {
  de: {
    activeTab: "Aktiver Tab",
    auditBtn: "Diese Seite prüfen",
    auditing: "Prüfung läuft…",
    noTab: "Kein Tab erkannt",
    untitled: "Ohne Titel",
    internalHint: "Diese Seite kann nicht geprüft werden (interne Browser-Seite). Öffne eine normale Website (http/https) und klicke erneut.",
    webTab: "Website",
    internalTab: "intern",
    backendLabel: "Backend-URL",
    save: "Speichern",
    test: "Verbindung testen",
    testing: "Teste…",
    backendOk: "Backend erreichbar",
    backendBad: "Backend nicht erreichbar",
    backendSaved: "Gespeichert",
    backendInvalid: "Ungültige URL – bitte mit http:// oder https:// angeben.",
    demoMode: "Demo-Modus (schnell, ohne externe Provider)",
    backendHint: "Tipp: Codespaces-Forwarding-URL (https://…app.github.dev) oder Render-URL (https://…onrender.com) einfach hier einfügen.",
    agentTitle: "SiteRadar Agent",
    running: "läuft",
    done: "fertig",
    error: "Fehler",
    working: "Agent arbeitet…",
    summary: "Website-Zusammenfassung",
    categories: "Kategorien",
    issues: "Wichtigste Probleme",
    noIssues: "Keine Probleme gefunden – sehr gut!",
    nextSteps: "Nächste Schritte",
    ownerReport: "Inhaber-Bericht öffnen",
    techReport: "Techniker-Bericht öffnen",
    openApp: "In SiteRadar-App öffnen",
    fixes: "Fertige Fixes",
    copy: "Kopieren",
    copied: "Kopiert ✓",
    chat: "Agent fragen",
    chatPlaceholder: "z. B. Welche Impressum-Angaben fehlen?",
    send: "Senden",
    thinking: "Agent denkt nach…",
    retry: "Erneut versuchen",
    checkBackend: "Backend-URL prüfen",
    connTitle: "SiteRadar-Backend nicht erreichbar",
    connText: "Unter {url} antwortet kein SiteRadar-Backend. Starte es im Terminal mit \"npm start\" (Port 3000) oder prüfe die Backend-URL im Zahnrad-Menü ⚙.",
    auditFailed: "Prüfung fehlgeschlagen",
    streamEnded: "Der Stream wurde ohne Ergebnis beendet. Ist die Website erreichbar?",
    impact: "Auswirkung",
    evidence: "Nachweis",
    sev_critical: "kritisch",
    sev_high: "wichtig",
    sev_medium: "mittel",
    grade: "Note",
    problems: "Verbesserungspunkte",
    criticalN: "kritisch",
    chatError: "Agent-Chat fehlgeschlagen: ",
    grok: "Grok",
    fallback: "Fallback",
    fixesOpened: "Hier sind die fertigen Code-Fixes zum Kopieren.",
    similarHint: "Ähnliche Betriebe findest du in der SiteRadar-App im Tab „Leads“.",
    impressumFix: "Impressum-Fix ansehen",
    cveExplain: "CVE-Risiken erklären",
    ownerMail: "E-Mail an Inhaber",
    ownerMailPrompt: "Schreib mir eine kurze E-Mail an den Inhaber.",
    cvePrompt: "Erkläre die CVE-Risiken einfach für den Inhaber.",
    impressumPrompt: "Welche Pflichtangaben fehlen im Impressum?",
    popupBlocked: "Bericht konnte nicht geöffnet werden.",
  },
  en: {
    activeTab: "Active tab",
    auditBtn: "Audit this page",
    auditing: "Auditing…",
    noTab: "No tab detected",
    untitled: "Untitled",
    internalHint: "This page cannot be audited (internal browser page). Open a normal website (http/https) and try again.",
    webTab: "Website",
    internalTab: "internal",
    backendLabel: "Backend URL",
    save: "Save",
    test: "Test connection",
    testing: "Testing…",
    backendOk: "Backend reachable",
    backendBad: "Backend not reachable",
    backendSaved: "Saved",
    backendInvalid: "Invalid URL – please include http:// or https://.",
    demoMode: "Demo mode (fast, no external providers)",
    backendHint: "Tip: paste a Codespaces forwarding URL (https://…app.github.dev) or a Render URL (https://…onrender.com) here.",
    agentTitle: "SiteRadar Agent",
    running: "running",
    done: "done",
    error: "error",
    working: "Agent working…",
    summary: "Website summary",
    categories: "Categories",
    issues: "Top issues",
    noIssues: "No issues found – great!",
    nextSteps: "Next steps",
    ownerReport: "Open Owner Report",
    techReport: "Open Technician Report",
    openApp: "Open in SiteRadar app",
    fixes: "Copy-ready fixes",
    copy: "Copy",
    copied: "Copied ✓",
    chat: "Ask the agent",
    chatPlaceholder: "e.g. Which Impressum details are missing?",
    send: "Send",
    thinking: "Agent is thinking…",
    retry: "Try again",
    checkBackend: "Check backend URL",
    connTitle: "SiteRadar backend not reachable",
    connText: "No SiteRadar backend responds at {url}. Start it in a terminal with \"npm start\" (port 3000) or check the backend URL in the gear menu ⚙.",
    auditFailed: "Audit failed",
    streamEnded: "The stream ended without a result. Is the website reachable?",
    impact: "Impact",
    evidence: "Evidence",
    sev_critical: "critical",
    sev_high: "high",
    sev_medium: "medium",
    grade: "Grade",
    problems: "improvements",
    criticalN: "critical",
    chatError: "Agent chat failed: ",
    grok: "Grok",
    fallback: "fallback",
    fixesOpened: "Here are the copy-ready code fixes.",
    similarHint: "Find similar businesses in the SiteRadar app under the “Leads” tab.",
    impressumFix: "Show Impressum fix",
    cveExplain: "Explain CVE risks",
    ownerMail: "Email to owner",
    ownerMailPrompt: "Write a short email to the owner.",
    cvePrompt: "Explain the CVE risks simply for the owner.",
    impressumPrompt: "Which legal details are missing in the Impressum?",
    popupBlocked: "Could not open the report.",
  },
};

// ---------------------------------------------------------------- state
const DEFAULT_BACKEND = "http://localhost:3000";
const STORE_KEYS = { backend: "siteradar.backendUrl", lang: "siteradar.lang", demo: "siteradar.demoMode" };

let lang: Lang = "de";
let backendUrl = DEFAULT_BACKEND;
let demoMode = false;
let activeTab: ActiveTabInfo | null = null;
let latestResult: FullAuditResponse | null = null;
let auditAbort: AbortController | null = null;
let auditing = false;
let chatting = false;
let lastAuditedUrl = "";

const t = (key: string): string => I18N[lang][key] ?? I18N.de[key] ?? key;

function $<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error("Missing element #" + id);
  return el as T;
}

function show(el: HTMLElement, visible: boolean): void {
  el.classList.toggle("hidden", !visible);
}

function fmtTime(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString(lang === "de" ? "de-AT" : "en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function isAuditable(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

function normalizeBackend(raw: string): string | null {
  let v = raw.trim();
  if (!v) return DEFAULT_BACKEND;
  if (!/^https?:\/\//i.test(v)) v = (/^(localhost|127\.0\.0\.1)/i.test(v) ? "http://" : "https://") + v;
  try {
    const u = new URL(v);
    return (u.origin + u.pathname).replace(/\/+$/, "");
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- storage
async function loadPrefs(): Promise<void> {
  try {
    const data = await chrome.storage.local.get([STORE_KEYS.backend, STORE_KEYS.lang, STORE_KEYS.demo]);
    const b = data[STORE_KEYS.backend];
    if (typeof b === "string" && b) backendUrl = normalizeBackend(b) ?? DEFAULT_BACKEND;
    if (data[STORE_KEYS.lang] === "en" || data[STORE_KEYS.lang] === "de") lang = data[STORE_KEYS.lang] as Lang;
    demoMode = data[STORE_KEYS.demo] === true;
  } catch {
    /* defaults */
  }
}

function savePref(key: string, value: unknown): void {
  void chrome.storage.local.set({ [key]: value }).catch(() => undefined);
}

// ---------------------------------------------------------------- language
function applyLanguage(): void {
  document.documentElement.lang = lang;
  $("langDe").classList.toggle("active", lang === "de");
  $("langEn").classList.toggle("active", lang === "en");
  $("activeTabLabel").textContent = t("activeTab");
  $("backendLabel").textContent = t("backendLabel");
  $("backendSave").textContent = t("save");
  $("backendTest").textContent = t("test");
  $("demoModeLabel").textContent = t("demoMode");
  $("backendHint").textContent = t("backendHint");
  $("agentTitle").textContent = t("agentTitle");
  $("agentWorkingText").textContent = t("working");
  $("summaryLabel").textContent = t("summary");
  $("categoriesLabel").textContent = t("categories");
  $("issuesLabel").textContent = t("issues");
  $("nextStepsLabel").textContent = t("nextSteps");
  $("openOwnerBtn").textContent = t("ownerReport");
  $("openTechBtn").textContent = t("techReport");
  $("openAppBtn").textContent = t("openApp");
  $("fixesLabel").textContent = t("fixes");
  $("copyFixBtn").textContent = t("copy");
  $("chatLabel").textContent = t("chat");
  $<HTMLInputElement>("chatInput").placeholder = t("chatPlaceholder");
  $("chatSend").textContent = t("send");
  $("errorRetry").textContent = t("retry");
  $("errorSettings").textContent = t("checkBackend");
  updateAuditButton();
  renderActiveTab();
  if (latestResult) renderResult(latestResult);
}

function setLanguage(next: Lang): void {
  lang = next;
  savePref(STORE_KEYS.lang, lang);
  applyLanguage();
}

// ---------------------------------------------------------------- active tab
function renderActiveTab(): void {
  const titleEl = $("tabTitle");
  const urlEl = $("tabUrl");
  const badge = $("tabBadge");
  const hint = $("tabHint");
  if (!activeTab || (!activeTab.url && !activeTab.title)) {
    titleEl.textContent = t("noTab");
    urlEl.textContent = "";
    badge.textContent = "–";
    badge.className = "badge badge-muted";
    show(hint, false);
  } else {
    const ok = activeTab.auditable && isAuditable(activeTab.url);
    titleEl.textContent = activeTab.title || hostOf(activeTab.url) || t("untitled");
    urlEl.textContent = activeTab.url;
    badge.textContent = ok ? t("webTab") : t("internalTab");
    badge.className = "badge " + (ok ? "badge-info" : "badge-amber");
    hint.textContent = t("internalHint");
    show(hint, !ok);
  }
  updateAuditButton();
}

function updateAuditButton(): void {
  const btn = $<HTMLButtonElement>("auditBtn");
  const ok = Boolean(activeTab && activeTab.auditable && isAuditable(activeTab.url));
  btn.disabled = auditing || !ok;
  btn.textContent = auditing ? t("auditing") : t("auditBtn");
}

async function refreshActiveTab(): Promise<void> {
  let info: ActiveTabInfo | null = null;
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tab = tabs[0];
    if (tab) {
      const url = tab.url || tab.pendingUrl || "";
      info = { tabId: tab.id ?? null, url, title: tab.title || "", auditable: isAuditable(url) };
    }
  } catch {
    /* fall back to background */
  }
  if (!info) {
    try {
      info = (await chrome.runtime.sendMessage({ type: "GET_ACTIVE_TAB" })) as ActiveTabInfo;
    } catch {
      info = null;
    }
  }
  activeTab = info;
  renderActiveTab();
}

// ---------------------------------------------------------------- backend status
function setBackendDot(state: "ok" | "bad" | "unknown"): void {
  $("backendDot").className = "status-dot " + state;
}

async function checkBackend(manual = false): Promise<boolean> {
  const statusEl = $("backendStatusText");
  if (manual) statusEl.textContent = t("testing");
  try {
    const res = await fetch(backendUrl + "/api/health", { signal: AbortSignal.timeout(6000), cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = (await res.json().catch(() => ({}))) as { providers?: Record<string, boolean> };
    const p = data.providers;
    const extra = p ? " · Grok " + (p.grok ? "on" : "off") + " · Olostep " + (p.olostep ? "on" : "off") + " · Apify " + (p.apify ? "on" : "off") : "";
    statusEl.textContent = "✓ " + t("backendOk") + " (" + backendUrl.replace(/^https?:\/\//, "") + ")" + extra;
    setBackendDot("ok");
    return true;
  } catch {
    statusEl.textContent = "✗ " + t("backendBad") + " (" + backendUrl.replace(/^https?:\/\//, "") + ")";
    setBackendDot("bad");
    return false;
  }
}

function toggleSettings(open?: boolean): void {
  const panel = $("settingsPanel");
  const next = open ?? panel.classList.contains("hidden");
  show(panel, next);
  $("settingsToggle").setAttribute("aria-expanded", String(next));
  if (next) {
    $<HTMLInputElement>("backendInput").value = backendUrl;
    void checkBackend();
  }
}

function applyBackendInput(): void {
  const input = $<HTMLInputElement>("backendInput");
  const normalized = normalizeBackend(input.value);
  if (!normalized) {
    $("backendStatusText").textContent = t("backendInvalid");
    return;
  }
  backendUrl = normalized;
  input.value = backendUrl;
  savePref(STORE_KEYS.backend, backendUrl);
  void checkBackend(true);
}

// ---------------------------------------------------------------- errors
function showError(title: string, text: string): void {
  $("errorTitle").textContent = title;
  $("errorText").textContent = text;
  show($("errorCard"), true);
}

function hideError(): void {
  show($("errorCard"), false);
}

function isConnectionError(err: unknown): boolean {
  if (err instanceof TypeError) return true;
  const msg = err instanceof Error ? err.message : String(err);
  return /failed to fetch|networkerror|load failed|timeout|aborted/i.test(msg) && !(err instanceof Error && err.name === "AbortError" && auditAbort === null);
}

// ---------------------------------------------------------------- agent feed
function setAgentStatus(state: "running" | "done" | "error"): void {
  const badge = $("agentStatus");
  badge.textContent = t(state);
  badge.className = "badge " + (state === "running" ? "badge-info" : state === "done" ? "badge-green" : "badge-red");
  show($("agentWorking"), state === "running");
}

function addFeed(message: string, status: Status = "done", timestamp?: string, durationMs?: number): void {
  const li = document.createElement("li");
  const dot = document.createElement("span");
  dot.className = "dot " + status;
  const text = document.createElement("span");
  text.textContent = message + (durationMs !== undefined ? " (" + durationMs + " ms)" : "");
  const time = document.createElement("time");
  time.textContent = fmtTime(timestamp);
  li.append(dot, text, time);
  $("agentFeed").appendChild(li);
  li.scrollIntoView({ block: "nearest" });
}

function markRunningDone(): void {
  $("agentFeed").querySelectorAll(".dot.running").forEach((d) => (d.className = "dot done"));
}

// ---------------------------------------------------------------- SSE parser
async function readSseStream(response: Response, handlers: Record<string, (data: unknown) => void>): Promise<void> {
  if (!response.body) throw new Error("No response body");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";

  const dispatch = (block: string): void => {
    let event = "message";
    const dataLines: string[] = [];
    for (const raw of block.split("\n")) {
      const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
      if (line.startsWith(":")) continue;
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) dataLines.push(line.slice(5).replace(/^ /, ""));
    }
    if (!dataLines.length) return;
    let data: unknown;
    try {
      data = JSON.parse(dataLines.join("\n"));
    } catch {
      return;
    }
    handlers[event]?.(data);
  };

  const sep = (): [number, number] | null => {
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
    let hit: [number, number] | null;
    while ((hit = sep())) {
      dispatch(buf.slice(0, hit[0]));
      buf = buf.slice(hit[0] + hit[1]);
    }
  }
  buf += decoder.decode();
  if (buf.trim()) dispatch(buf);
}

// ---------------------------------------------------------------- audit
function scoreClass(score: number): string {
  return score >= 80 ? "good" : score >= 60 ? "mid" : "bad";
}

async function startAudit(): Promise<void> {
  if (auditing || !activeTab || !isAuditable(activeTab.url)) return;
  const url = activeTab.url;
  lastAuditedUrl = url;
  auditing = true;
  latestResult = null;
  updateAuditButton();
  hideError();
  show($("resultArea"), false);
  show($("chatCard"), false);
  show($("fixesCard"), false);
  $("agentFeed").innerHTML = "";
  $("chatThread").innerHTML = "";
  $("chatSuggestions").innerHTML = "";
  show($("agentCard"), true);
  setAgentStatus("running");

  const controller = new AbortController();
  auditAbort = controller;
  let sawNarration = false;
  let gotResult = false;
  let streamError: string | null = null;

  try {
    const res = await fetch(backendUrl + "/api/audit/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify({ url, lang, demoMode }),
      signal: controller.signal,
    });
    if (!res.ok) {
      let msg = "";
      try {
        msg = ((await res.json()) as { error?: string }).error || "";
      } catch {
        /* ignore */
      }
      throw new Error(msg || "HTTP " + res.status);
    }
    await readSseStream(res, {
      step: (d) => {
        const s = d as StepEvent;
        if (!s?.message) return;
        // Narration is the agent voice; technical steps are only shown if the backend sends no narration.
        if (!sawNarration) {
          if (s.status === "running") markRunningDone();
          addFeed(s.message, s.status ?? "done", s.timestamp, s.durationMs);
        } else if (s.status === "warn") {
          markRunningDone();
          addFeed(s.message, "warn", s.timestamp, s.durationMs);
        }
      },
      narration: (d) => {
        const n = d as NarrationEvent;
        if (!n?.message) return;
        if (!sawNarration) {
          sawNarration = true;
          $("agentFeed").innerHTML = "";
        }
        markRunningDone();
        addFeed(n.message, n.status ?? "done", n.timestamp);
      },
      progress: (d) => {
        const n = d as NarrationEvent;
        if (n?.message) addFeed(n.message, n.status ?? "running", n.timestamp);
      },
      result: (d) => {
        gotResult = true;
        latestResult = d as FullAuditResponse;
      },
      error: (d) => {
        streamError = (d as { error?: string })?.error || null;
      },
    });
    markRunningDone();
    if (gotResult && latestResult) {
      setAgentStatus("done");
      renderResult(latestResult);
    } else {
      setAgentStatus("error");
      addFeed(streamError || t("streamEnded"), "error");
      showError(t("auditFailed"), streamError || t("streamEnded"));
    }
  } catch (err) {
    markRunningDone();
    setAgentStatus("error");
    if (isConnectionError(err)) {
      const text = t("connText").replace("{url}", backendUrl);
      addFeed(text, "error");
      showError(t("connTitle"), text);
      setBackendDot("bad");
    } else {
      const msg = err instanceof Error ? err.message : String(err);
      addFeed(msg, "error");
      showError(t("auditFailed"), msg);
    }
  } finally {
    auditing = false;
    if (auditAbort === controller) auditAbort = null;
    updateAuditButton();
  }
}

// ---------------------------------------------------------------- result rendering
function summaryToText(v: unknown): string {
  if (!v) return "";
  if (typeof v === "string") return v.trim();
  if (typeof v === "object") {
    const o = v as WebsiteSummaryLike;
    return (o.text || o.summary || "").trim();
  }
  return "";
}

function websiteSummary(r: FullAuditResponse): string {
  const direct =
    summaryToText(r.websiteSummary) ||
    summaryToText(r.fixes?.websiteSummary) ||
    summaryToText(r.summary) ||
    summaryToText(r.siteSummary) ||
    summaryToText(r.research?.summary);
  if (direct) return direct;
  const pages = r.crawl?.pages || [];
  const home = pages.find((p) => p.role === "home") || pages[0];
  if (home?.metaDescription?.trim()) return home.metaDescription.trim();
  return "";
}

function renderResult(r: FullAuditResponse): void {
  show($("resultArea"), true);
  show($("chatCard"), true);

  const score = Math.round(r.audit?.overallScore ?? 0);
  const grade = r.audit?.grade ?? "–";
  const badge = $("scoreBadge");
  badge.textContent = grade;
  badge.className = "score-badge " + scoreClass(score);
  $("scoreValue").textContent = score + "/100";
  const gradeBadge = $("gradeBadge");
  gradeBadge.textContent = t("grade") + " " + grade;
  gradeBadge.className = "badge " + (score >= 80 ? "badge-green" : score >= 60 ? "badge-amber" : "badge-red");
  $("scoreHost").textContent = hostOf(r.url || lastAuditedUrl);
  const issues = r.audit?.issues || [];
  const critical = issues.filter((i) => i.severity === "critical").length;
  $("scoreIssues").textContent = issues.length + " " + t("problems") + (critical ? " · " + critical + " " + t("criticalN") : "");

  // Agent Decision
  const sp = r.audit?.siteProfile;
  const decCard = $("decisionCard");
  if (sp) {
    $("siteTypeBadge").textContent = sp.siteTypeLabel || sp.siteType;
    const rb = $("riskBadge");
    rb.textContent = (lang === "de" ? "Risiko: " : "Risk: ") + sp.riskLevel;
    rb.className = "badge " + (sp.riskLevel === "high" ? "badge-red" : sp.riskLevel === "medium" ? "badge-amber" : "badge-green");
    $("decisionText").textContent = sp.agentDecision || "";
    show(decCard, true);
  } else {
    show(decCard, false);
  }

  // Contact Card
  const ct = r.audit?.contacts;
  const ctBody = $("contactBody");
  $("contactLabel").textContent = lang === "de" ? "Ansprechpartner & Kontakt" : "Contact & Owner";
  ctBody.innerHTML = "";
  const ctRows: HTMLElement[] = [];
  if (ct?.companyOrOwner) {
    const d = document.createElement("div");
    d.className = "contact-item";
    d.textContent = ct.companyOrOwner;
    ctRows.push(d);
  }
  for (const e of (ct?.emails || []).slice(0, 2)) {
    const d = document.createElement("div");
    d.className = "contact-item";
    const a = document.createElement("a");
    a.href = "mailto:" + e.value;
    a.textContent = e.value;
    const s = document.createElement("span");
    s.className = "tiny-muted";
    s.textContent = e.source;
    d.append(a, s);
    ctRows.push(d);
  }
  for (const p of (ct?.phones || []).slice(0, 2)) {
    const d = document.createElement("div");
    d.className = "contact-item";
    const a = document.createElement("a");
    a.href = "tel:" + p.value.replace(/[^+0-9]/g, "");
    a.textContent = p.value;
    const s = document.createElement("span");
    s.className = "tiny-muted";
    s.textContent = p.source;
    d.append(a, s);
    ctRows.push(d);
  }
  if (ct?.address) {
    const d = document.createElement("div");
    d.className = "contact-item";
    d.textContent = ct.address;
    ctRows.push(d);
  }
  ctRows.forEach((el) => ctBody.appendChild(el));
  show($("contactCard"), ctRows.length > 0);

  // Summary
  const ws = websiteSummary(r);
  const agentSum = (r.agentSummary || "").trim();
  $("summaryText").textContent = ws || agentSum;
  // The backend prefixes agentSummary with the website summary — drop that duplicate part.
  let recap = agentSum;
  if (ws && recap.includes(ws)) recap = recap.slice(recap.indexOf(ws) + ws.length).trim();
  $("agentSummaryText").textContent = ws ? recap : "";
  show($("summaryCard"), Boolean(ws || agentSum));

  // Categories
  const bars = $("categoryBars");
  bars.innerHTML = "";
  for (const c of r.audit?.categories || []) {
    const row = document.createElement("div");
    row.className = "bar-row";
    const label = document.createElement("span");
    label.className = "bar-label";
    label.textContent = lang === "en" && c.technicalLabel ? c.technicalLabel : c.label;
    label.title = c.summary || "";
    const val = document.createElement("span");
    val.className = "bar-val";
    const bdRow = (r.audit?.scoreBreakdown || []).find((b) => b.key === c.key);
    val.textContent = bdRow && bdRow.weightPercent === 0 ? (lang === "de" ? "0 % (n/a)" : "0% (n/a)") : Math.round(c.score) + "/100" + (bdRow ? " (" + bdRow.weightPercent + "%)" : "");
    const track = document.createElement("div");
    track.className = "bar-track";
    const fill = document.createElement("div");
    fill.className = "bar-fill " + scoreClass(c.score);
    fill.style.width = Math.max(0, Math.min(100, c.score)) + "%";
    track.appendChild(fill);
    row.append(label, val, track);
    bars.appendChild(row);
  }

  // Issues: critical/high first, then medium
  const order = { critical: 0, high: 1, medium: 2 } as const;
  const focusIds = new Set(r.focusIssueIds || []);
  const sorted = [...issues].sort((a, b) => (order[a.severity] ?? 3) - (order[b.severity] ?? 3));
  const top = sorted.filter((i) => i.severity !== "medium");
  const list = (top.length ? top : sorted).slice(0, 6);
  const ul = $("issuesList");
  ul.innerHTML = "";
  if (!list.length) {
    const li = document.createElement("li");
    li.className = "tiny-muted";
    li.textContent = t("noIssues");
    ul.appendChild(li);
  }
  for (const issue of list) {
    const li = document.createElement("li");
    const det = document.createElement("details");
    det.className = "issue" + (focusIds.has(issue.id) ? " focus-hit" : "");
    const sum = document.createElement("summary");
    const sev = document.createElement("span");
    sev.className = "badge sev " + (issue.severity === "critical" ? "badge-red" : issue.severity === "high" ? "badge-amber" : "badge-muted");
    sev.textContent = t("sev_" + issue.severity);
    const title = document.createElement("span");
    title.textContent = lang === "de" ? issue.ownerTitle || issue.title : issue.title;
    sum.append(sev, title);
    const body = document.createElement("div");
    body.className = "issue-body";
    const expl = document.createElement("p");
    expl.textContent = lang === "de" ? issue.ownerExplanation || issue.explanation : issue.explanation;
    body.appendChild(expl);
    if (issue.impact) {
      const imp = document.createElement("p");
      imp.textContent = t("impact") + ": " + issue.impact;
      body.appendChild(imp);
    }
    if (issue.evidence) {
      const ev = document.createElement("code");
      ev.textContent = issue.evidence;
      body.appendChild(ev);
    }
    det.append(sum, body);
    li.appendChild(det);
    ul.appendChild(li);
  }

  renderNextSteps(r);
  renderFixes(r);
}

function chip(label: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "chip";
  b.textContent = label;
  b.addEventListener("click", onClick);
  return b;
}

function renderNextSteps(r: FullAuditResponse): void {
  const box = $("nextSteps");
  box.innerHTML = "";
  const steps = r.nextSteps && r.nextSteps.length ? r.nextSteps : [];
  for (const a of steps) box.appendChild(chip(a.label, () => handleAction(a)));
  // Always-available quick actions
  const defaults: AgentAction[] = [
    { id: "legal_explain", label: t("impressumFix"), prompt: t("impressumPrompt") },
    { id: "explain_cve", label: t("cveExplain"), prompt: t("cvePrompt") },
    { id: "owner_email", label: t("ownerMail"), prompt: t("ownerMailPrompt") },
  ];
  for (const d of defaults) {
    if (!steps.some((s) => s.id === d.id)) box.appendChild(chip(d.label, () => handleAction(d)));
  }
}

const FIX_TABS: { key: "headSeoSnippet" | "localBusinessJsonLd" | "contactCtaHtml"; label: string }[] = [
  { key: "headSeoSnippet", label: "SEO <head>" },
  { key: "localBusinessJsonLd", label: "JSON-LD" },
  { key: "contactCtaHtml", label: "Kontakt-CTA" },
];
let activeFix: "headSeoSnippet" | "localBusinessJsonLd" | "contactCtaHtml" = "headSeoSnippet";

function renderFixes(r: FullAuditResponse): void {
  const tabs = $("fixTabs");
  tabs.innerHTML = "";
  const available = FIX_TABS.filter((f) => r.fixes?.[f.key]);
  if (!available.length) {
    show($("fixesCard"), false);
    return;
  }
  if (!available.some((f) => f.key === activeFix)) activeFix = available[0].key;
  for (const f of available) {
    const c = chip(f.label, () => {
      activeFix = f.key;
      renderFixes(r);
    });
    c.classList.toggle("active", f.key === activeFix);
    tabs.appendChild(c);
  }
  $("fixCode").textContent = r.fixes?.[activeFix] || "";
}

function showFixes(): void {
  if (!latestResult) return;
  renderFixes(latestResult);
  const card = $("fixesCard");
  if (!latestResult.fixes) return;
  show(card, true);
  card.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function openReport(kind: "owner" | "tech"): Promise<void> {
  const html = kind === "owner" ? latestResult?.reports?.ownerHtml : latestResult?.reports?.technicianHtml;
  if (!html) return;
  try {
    await chrome.storage.local.set({ "siteradar.report": { html, kind, host: hostOf(latestResult?.url || ""), lang } });
    await chrome.tabs.create({ url: chrome.runtime.getURL("report.html") });
  } catch {
    showError(t("popupBlocked"), "");
  }
}

function handleAction(a: AgentAction): void {
  switch (a.id) {
    case "owner_pdf":
      void openReport("owner");
      return;
    case "legal_fix":
    case "tech_fixes":
      showFixes();
      void sendChat(a.prompt || (a.id === "legal_fix" ? t("impressumPrompt") : a.label));
      return;
    case "find_similar":
      addChat("agent", t("similarHint"));
      void chrome.tabs.create({ url: backendUrl + "/" });
      return;
    default:
      void sendChat(a.prompt || a.label);
  }
}

// ---------------------------------------------------------------- chat
function addChat(role: "user" | "agent", text: string, opts: { error?: boolean; meta?: string } = {}): HTMLElement {
  const div = document.createElement("div");
  div.className = "msg " + role + (opts.error ? " error" : "");
  div.textContent = text;
  if (opts.meta) {
    const m = document.createElement("span");
    m.className = "meta";
    m.textContent = opts.meta;
    div.appendChild(m);
  }
  const thread = $("chatThread");
  thread.appendChild(div);
  thread.scrollTop = thread.scrollHeight;
  return div;
}

function renderSuggestions(actions: AgentAction[] | undefined): void {
  const box = $("chatSuggestions");
  box.innerHTML = "";
  for (const a of actions || []) box.appendChild(chip(a.label, () => handleAction(a)));
}

async function sendChat(message: string): Promise<void> {
  const msg = message.trim();
  if (!msg || chatting || !latestResult) return;
  chatting = true;
  $<HTMLButtonElement>("chatSend").disabled = true;
  addChat("user", msg);
  $("chatSuggestions").innerHTML = "";
  const pending = addChat("agent", t("thinking"));
  try {
    const res = await fetch(backendUrl + "/api/agent/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: msg,
        lang,
        auditId: latestResult.auditId || latestResult.runId,
        auditContext: latestResult,
      }),
    });
    if (!res.ok) {
      let m = "";
      try {
        m = ((await res.json()) as { error?: string }).error || "";
      } catch {
        /* ignore */
      }
      throw new Error(m || "HTTP " + res.status);
    }
    const data = (await res.json()) as AgentChatResponse;
    pending.remove();
    addChat("agent", data.reply || "–", { meta: data.mode ? (data.mode === "grok" ? t("grok") + (data.model ? " · " + data.model : "") : t("fallback")) : undefined });
    renderSuggestions(data.suggestedActions);
  } catch (err) {
    pending.remove();
    const text = isConnectionError(err) ? t("connText").replace("{url}", backendUrl) : t("chatError") + (err instanceof Error ? err.message : String(err));
    addChat("agent", text, { error: true });
  } finally {
    chatting = false;
    $<HTMLButtonElement>("chatSend").disabled = false;
  }
}

// ---------------------------------------------------------------- init
async function init(): Promise<void> {
  await loadPrefs();
  $<HTMLInputElement>("backendInput").value = backendUrl;
  $<HTMLInputElement>("demoModeToggle").checked = demoMode;
  applyLanguage();

  $("langDe").addEventListener("click", () => setLanguage("de"));
  $("langEn").addEventListener("click", () => setLanguage("en"));
  $("settingsToggle").addEventListener("click", () => toggleSettings());
  $("backendSave").addEventListener("click", applyBackendInput);
  $<HTMLInputElement>("backendInput").addEventListener("keydown", (e) => {
    if ((e as KeyboardEvent).key === "Enter") applyBackendInput();
  });
  $("backendPresets").addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-backend]");
    if (!b) return;
    $<HTMLInputElement>("backendInput").value = b.dataset.backend || DEFAULT_BACKEND;
    applyBackendInput();
  });
  $("backendTest").addEventListener("click", () => void checkBackend(true));
  $("demoModeToggle").addEventListener("change", (e) => {
    demoMode = (e.target as HTMLInputElement).checked;
    savePref(STORE_KEYS.demo, demoMode);
  });

  $("auditBtn").addEventListener("click", () => void startAudit());
  $("errorRetry").addEventListener("click", () => {
    hideError();
    void startAudit();
  });
  $("errorSettings").addEventListener("click", () => toggleSettings(true));

  $("openOwnerBtn").addEventListener("click", () => void openReport("owner"));
  $("openTechBtn").addEventListener("click", () => void openReport("tech"));
  $("openAppBtn").addEventListener("click", () => void chrome.tabs.create({ url: backendUrl + "/" }));
  $("copyFixBtn").addEventListener("click", async () => {
    const txt = $("fixCode").textContent || "";
    try {
      await navigator.clipboard.writeText(txt);
      $("copyFixBtn").textContent = t("copied");
      setTimeout(() => ($("copyFixBtn").textContent = t("copy")), 1500);
    } catch {
      /* clipboard unavailable */
    }
  });

  $("chatForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = $<HTMLInputElement>("chatInput");
    const v = input.value;
    input.value = "";
    void sendChat(v);
  });

  chrome.runtime.onMessage.addListener((message: unknown) => {
    const msg = message as { type?: string; tab?: ActiveTabInfo } | null;
    if (msg?.type === "ACTIVE_TAB_CHANGED" && msg.tab) {
      // Prefer a fresh direct query (current window) but accept broadcast as fallback.
      void refreshActiveTab();
    }
  });
  chrome.tabs.onActivated.addListener(() => void refreshActiveTab());
  chrome.tabs.onUpdated.addListener((_id, changeInfo, tab) => {
    if (tab.active && (changeInfo.status === "complete" || changeInfo.url !== undefined || changeInfo.title !== undefined)) void refreshActiveTab();
  });
  window.addEventListener("focus", () => void refreshActiveTab());
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) void refreshActiveTab();
  });

  await refreshActiveTab();
  void checkBackend();
}

void init();
