import {
  AgentAction,
  AgentChatRequest,
  AgentChatResponse,
  AppLang,
  AuditFocus,
  AuditIssue,
  FullAuditResponse,
} from "./types";
import { logger } from "./logger";

export const AUDIT_FOCUS_VALUES: AuditFocus[] = ["impressum", "privacy", "mobile", "maps", "cve", "seo"];

export function parseFocus(raw: unknown): AuditFocus[] {
  let list: unknown = raw;
  if (typeof raw === "string") {
    const s = raw.trim();
    if (!s) return [];
    try {
      list = s.startsWith("[") ? JSON.parse(s) : s.split(",");
    } catch {
      list = s.split(",");
    }
  }
  if (!Array.isArray(list)) return [];
  const out: AuditFocus[] = [];
  for (const v of list) {
    const f = String(v).trim() as AuditFocus;
    if (AUDIT_FOCUS_VALUES.includes(f) && !out.includes(f)) out.push(f);
  }
  return out;
}

export function issueMatchesFocus(issue: Pick<AuditIssue, "id" | "category">, focus: AuditFocus): boolean {
  const id = issue.id || "";
  switch (focus) {
    case "impressum":
      return id.startsWith("dach-") && !/privacy|fonts|trackers/.test(id);
    case "privacy":
      return /privacy|google-fonts|trackers/.test(id);
    case "mobile":
      return /tel-cta|viewport/.test(id);
    case "maps":
      return issue.category === "maps" || id.startsWith("maps-");
    case "seo":
      return issue.category === "seo" || issue.category === "a11y";
    case "cve":
      return false;
    default:
      return false;
  }
}

/** Stable re-order: findings matching the saved focus tags come first (score itself stays unchanged). */
export function applyFocusToAudit(result: FullAuditResponse, focus: AuditFocus[]): void {
  result.focus = focus;
  if (!focus.length) {
    result.focusIssueIds = [];
    return;
  }
  const matches = (i: AuditIssue) => focus.some((f) => issueMatchesFocus(i, f));
  const issues = result.audit.issues;
  result.focusIssueIds = issues.filter(matches).map((i) => i.id);
  result.audit.issues = [...issues.filter(matches), ...issues.filter((i) => !matches(i))];
  const prio = result.fixes.prioritizedFixes;
  if (Array.isArray(prio)) {
    const pm = (p: { title: string }) =>
      issues.some((i) => matches(i) && (i.title === p.title || i.ownerTitle === p.title));
    result.fixes.prioritizedFixes = [...prio.filter(pm), ...prio.filter((p) => !pm(p))].map((p, idx) => ({
      ...p,
      rank: idx + 1,
    }));
  }
}

interface StoredAudit {
  result: FullAuditResponse;
  city?: string;
  businessName?: string;
}

const MAX_STORED = 20;
const auditStore = new Map<string, StoredAudit>();

export function storeAudit(result: FullAuditResponse, meta: { city?: string; businessName?: string } = {}): void {
  auditStore.delete(result.runId);
  auditStore.set(result.runId, { result, city: meta.city, businessName: meta.businessName });
  while (auditStore.size > MAX_STORED) {
    const oldest = auditStore.keys().next().value;
    if (oldest === undefined) break;
    auditStore.delete(oldest);
  }
}

function isFullAudit(ctx: unknown): ctx is FullAuditResponse {
  const c = ctx as Partial<FullAuditResponse> | undefined;
  return Boolean(c && c.audit && Array.isArray(c.audit.issues) && c.crawl && c.fixes);
}

interface Ctx {
  isDe: boolean;
  url: string;
  host: string;
  city?: string;
  businessName?: string;
  score: number;
  grade: string;
  issues: AuditIssue[];
  critical: number;
  high: number;
  legalIssues: AuditIssue[];
  missingLegal: string[];
  privacyIssues: AuditIssue[];
  mapsIssues: AuditIssue[];
  mobileIssues: AuditIssue[];
  cves: FullAuditResponse["audit"]["securityAdvisories"];
  mapsStatus: string;
  napProblems: FullAuditResponse["audit"]["napDiff"];
  focus: AuditFocus[];
  result: FullAuditResponse;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function buildCtx(stored: StoredAudit, lang: AppLang, focus: AuditFocus[]): Ctx {
  const r = stored.result;
  const isDe = lang === "de";
  const issues = r.audit.issues || [];
  const legalIssues = issues.filter((i) => issueMatchesFocus(i, "impressum"));
  const missingLegal = (r.fixes.dachChecklist || []).filter((d) => d.status !== "ok").map((d) => d.item);
  return {
    isDe,
    url: r.url,
    host: r.crawl?.researchMode === "no-website" ? r.crawl.inputLabel || hostOf(r.url) : hostOf(r.url),
    city: stored.city || r.city,
    businessName: stored.businessName || r.businessName || r.maps?.name || undefined,
    score: r.audit.overallScore,
    grade: r.audit.grade,
    issues,
    critical: issues.filter((i) => i.severity === "critical").length,
    high: issues.filter((i) => i.severity === "high").length,
    legalIssues,
    missingLegal,
    privacyIssues: issues.filter((i) => issueMatchesFocus(i, "privacy")),
    mapsIssues: issues.filter((i) => issueMatchesFocus(i, "maps")),
    mobileIssues: issues.filter((i) => issueMatchesFocus(i, "mobile")),
    cves: r.audit.securityAdvisories || [],
    mapsStatus: r.maps?.status || "skipped",
    napProblems: (r.audit.napDiff || []).filter((n) => n.status === "mismatch" || n.status === "missing_on_site"),
    focus,
    result: r,
  };
}

function title(i: AuditIssue, isDe: boolean): string {
  return (isDe ? i.ownerTitle || i.title : i.title) || i.title;
}

function actionLabel(id: AgentAction["id"], c: Ctx): string {
  const de = c.isDe;
  switch (id) {
    case "legal_fix":
      return de ? "Impressum & Pflichtangaben fixen" : "Fix Impressum & legal details";
    case "legal_explain":
      return de ? "Fehlende Pflichtangaben erklären" : "Explain missing legal fields";
    case "owner_pdf":
      return de ? "Inhaber-Report als PDF drucken" : "Print Owner Report as PDF";
    case "tech_fixes":
      return de ? "Techniker-Fixes anzeigen" : "Show technician fixes";
    case "explain_cve":
      return de ? "CVE-Risiken für den Inhaber erklären" : "Explain CVE risks for the owner";
    case "maps_explain":
      return de ? "Google-Maps-Abweichungen erklären" : "Explain Google Maps mismatches";
    case "find_similar":
      return c.city
        ? de
          ? "Ähnliche Betriebe in " + c.city + " finden"
          : "Find similar businesses in " + c.city
        : de
          ? "Ähnliche Betriebe finden"
          : "Find similar businesses";
    case "priority":
      return de ? "Was ist der wichtigste Fix zuerst?" : "What is the top fix first?";
    case "owner_email":
      return de ? "Outreach-Mail an Kontakt" : "Draft outreach email";
    case "simulate_fix":
      return de ? "Fix anwenden & Score simulieren" : "Simulate fix & new score";
  }
}

function makeAction(id: AgentAction["id"], c: Ctx): AgentAction {
  const a: AgentAction = { id, label: actionLabel(id, c) };
  if (id === "legal_explain") a.prompt = c.isDe ? "Welche Pflichtangaben fehlen im Impressum?" : "Which legal details are missing in the Impressum?";
  if (id === "explain_cve") a.prompt = c.isDe ? "Erkläre die CVE-Risiken einfach für den Inhaber." : "Explain the CVE risks simply for the owner.";
  if (id === "maps_explain") a.prompt = c.isDe ? "Welche Google-Maps-Abweichungen gibt es?" : "Which Google Maps mismatches were found?";
  if (id === "priority") a.prompt = c.isDe ? "Was ist der wichtigste Fix zuerst?" : "What is the most important fix first?";
  if (id === "owner_email") a.prompt = c.isDe ? "Schreib mir eine kurze E-Mail an den Inhaber." : "Write a short email to the owner.";
  if (id === "find_similar") {
    if (c.city) a.city = c.city;
    a.branch = c.result.maps?.categories?.[0] || undefined;
  }
  return a;
}

/** 2–3 context-aware proactive next steps based on the real findings. */
export function buildNextSteps(stored: StoredAudit, lang: AppLang, focus: AuditFocus[] = []): AgentAction[] {
  const c = buildCtx(stored, lang, focus);
  const ids: AgentAction["id"][] = [];
  const add = (id: AgentAction["id"]) => {
    if (!ids.includes(id) && ids.length < 3) ids.push(id);
  };

  for (const f of focus) {
    if ((f === "impressum" || f === "privacy") && (c.legalIssues.length || c.privacyIssues.length || c.missingLegal.length)) add("legal_fix");
    if (f === "cve" && c.cves.length) add("explain_cve");
    if (f === "maps" && (c.mapsIssues.length || c.napProblems.length)) add("maps_explain");
    if (f === "mobile" && c.mobileIssues.length) add("tech_fixes");
    if (f === "seo") add("tech_fixes");
  }

  if (c.legalIssues.length || c.missingLegal.length) add("legal_fix");
  if (c.cves.length) add("explain_cve");
  if (c.mapsIssues.length || c.napProblems.length) add("maps_explain");
  add("owner_pdf");
  if (c.city) add("find_similar");
  add("tech_fixes");
  add("priority");
  return ids.slice(0, 3).map((id) => makeAction(id, c));
}

export function buildAgentSummary(stored: StoredAudit, lang: AppLang): string {
  const c = buildCtx(stored, lang, []);
  const top = c.issues.slice(0, 3).map((i) => title(i, c.isDe));
  if (c.isDe) {
    return (
      "Fertig! " + c.host + " erreicht " + c.score + "/100 (Note " + c.grade + "). " +
      "Ich habe " + c.issues.length + " Verbesserungspunkt(e) gefunden, davon " + c.critical + " kritisch und " + c.high + " wichtig" +
      (c.cves.length ? ", plus " + c.cves.length + " Sicherheits-/Update-Hinweis(e)" : "") +
      ". " +
      (top.length ? "Wichtigste Punkte: " + top.join("; ") + "." : "Die Grundlagen sehen sehr gut aus.") +
      " Wie kann ich dir weiterhelfen?"
    );
  }
  return (
    "Done! " + c.host + " scores " + c.score + "/100 (Grade " + c.grade + "). " +
    "I found " + c.issues.length + " improvement(s), " + c.critical + " critical and " + c.high + " high-priority" +
    (c.cves.length ? ", plus " + c.cves.length + " security/update advisory(ies)" : "") +
    ". " +
    (top.length ? "Top items: " + top.join("; ") + "." : "The fundamentals look very good.") +
    " How can I help next?"
  );
}

export function enrichAuditResult(
  result: FullAuditResponse,
  meta: { city?: string; businessName?: string; focus?: AuditFocus[]; demoMode?: boolean }
): FullAuditResponse {
  const focus = meta.focus || [];
  applyFocusToAudit(result, focus);
  result.auditId = result.runId;
  result.city = meta.city;
  result.businessName = meta.businessName;
  result.demoMode = Boolean(meta.demoMode);
  const stored = { result, city: meta.city, businessName: meta.businessName };
  result.agentSummary = buildAgentSummary(stored, result.lang);
  result.nextSteps = buildNextSteps(stored, result.lang, focus);
  storeAudit(result, meta);
  return result;
}

type Intent = "email" | "legal" | "cve" | "maps" | "pdf" | "mobile" | "seo" | "priority" | "summary";

function detectIntent(msg: string): Intent {
  const m = msg.toLowerCase();
  if (/mail|anschreib|outreach|nachricht|message|schreib|write/.test(m)) return "email";
  if (/cve|sicherheit|security|veraltet|outdated|vulnerab|schwachstelle|jquery|wordpress|bibliothek|librar/.test(m)) return "cve";
  if (/impressum|dsgvo|gdpr|datenschutz|privacy|recht|legal|pflicht|uid|firmenbuch/.test(m)) return "legal";
  if (/maps|nap|adresse|address|telefon|phone|öffnung|hours/.test(m)) return "maps";
  if (/pdf|bericht|report|druck|print/.test(m)) return "pdf";
  if (/mobil|mobile|handy|anruf|call|tel:/.test(m)) return "mobile";
  if (/seo|google|sichtbar|visibility|meta|ki-sicht/.test(m)) return "seo";
  if (/zuerst|wichtig|priorit|first|top|dringend|urgent|next|nächst/.test(m)) return "priority";
  return "summary";
}

function listIssues(items: AuditIssue[], isDe: boolean, max = 5): string {
  return items
    .slice(0, max)
    .map((i, idx) => idx + 1 + ". [" + i.severity + "] " + title(i, isDe) + " — " + (isDe ? i.ownerExplanation || i.explanation : i.explanation))
    .join("\n");
}

function ownerEmail(c: Ctx): string {
  const name = c.businessName || c.host;
  const top = c.issues.slice(0, 3).map((i) => "• " + title(i, c.isDe));
  if (c.isDe) {
    return (
      "Betreff: Kurzer Website-Check für " + name + " (" + c.score + "/100)\n\n" +
      "Guten Tag,\n\n" +
      "ich habe mir die Website " + c.host + " angesehen. Sie erreicht aktuell " + c.score + " von 100 Punkten. " +
      (top.length ? "Diese Punkte kosten Sie vermutlich gerade Kunden oder bergen rechtliche Risiken:\n" + top.join("\n") + "\n\n" : "\n") +
      "Gerne zeige ich Ihnen in 15 Minuten, wie sich das schnell und günstig beheben lässt.\n\n" +
      "Freundliche Grüße"
    );
  }
  return (
    "Subject: Quick website check for " + name + " (" + c.score + "/100)\n\n" +
    "Hello,\n\n" +
    "I reviewed " + c.host + ". It currently scores " + c.score + " out of 100. " +
    (top.length ? "These points may be costing you customers or creating legal risk:\n" + top.join("\n") + "\n\n" : "\n") +
    "I'd be happy to show you in a 15-minute call how to fix this quickly and affordably.\n\n" +
    "Best regards"
  );
}

export function fallbackReply(stored: StoredAudit, message: string, lang: AppLang, focus: AuditFocus[] = []): string {
  const c = buildCtx(stored, lang, focus);
  const de = c.isDe;
  const intent = detectIntent(message);
  const checklist = (c.result.fixes.dachChecklist || []).filter((d) => d.status !== "ok");

  switch (intent) {
    case "email":
      return (de ? "Hier ist ein kurzer Entwurf (bitte prüfen und selbst senden):\n\n" : "Here is a short draft (please review and send it yourself):\n\n") + ownerEmail(c);
    case "legal": {
      const parts: string[] = [];
      parts.push(
        de
          ? "Recht & Pflichtangaben auf " + c.host + ": " + c.legalIssues.length + " Impressum-Punkt(e), " + c.privacyIssues.length + " DSGVO-Punkt(e)."
          : "Legal & required details on " + c.host + ": " + c.legalIssues.length + " Impressum item(s), " + c.privacyIssues.length + " GDPR item(s)."
      );
      if (c.legalIssues.length || c.privacyIssues.length) parts.push(listIssues([...c.legalIssues, ...c.privacyIssues], de));
      if (checklist.length) {
        parts.push(
          (de ? "Rechts-Checkliste — offen/prüfen:\n" : "Legal checklist — open/review:\n") +
            checklist.map((d) => "• " + d.item + " (" + d.status + "): " + d.detail).join("\n")
        );
      }
      if (!c.legalIssues.length && !c.privacyIssues.length && !checklist.length) {
        parts.push(de ? "Alle geprüften Pflichtangaben sind vorhanden." : "All checked legal details are present.");
      } else {
        parts.push(de ? "Fertige Hinweise findest du unter „Code-Fixes → Rechts-Checkliste“." : "Copy-ready guidance is under “Code Fixes → Legal Checklist”.");
      }
      return parts.join("\n\n");
    }
    case "cve": {
      if (!c.cves.length) {
        return de
          ? "Ich habe auf " + c.host + " keine bekannten CVEs oder veralteten Bibliotheken gefunden (passive Prüfung gegen OSV.dev)."
          : "I found no known CVEs or outdated libraries on " + c.host + " (passive check against OSV.dev).";
      }
      return (
        (de
          ? c.cves.length + " Sicherheits-/Update-Hinweis(e) auf " + c.host + ", einfach erklärt:\n"
          : c.cves.length + " security/update advisory(ies) on " + c.host + ", explained simply:\n") +
        c.cves
          .slice(0, 5)
          .map(
            (s) =>
              "• " + s.component + " " + s.version + (s.cveIds?.length ? " (" + s.cveIds.slice(0, 3).join(", ") + ")" : "") + ": " + (de ? s.ownerSummary : s.techDetail) + " → " + s.recommendation
          )
          .join("\n") +
        (de
          ? "\n\nFür den Inhaber: Veraltete Bausteine sind wie ein altes Schloss — bekannte Schwachstellen können ausgenutzt werden. Ein Update schließt diese Lücken."
          : "\n\nFor the owner: outdated components are like an old lock — known weaknesses can be exploited. An update closes those gaps.")
      );
    }
    case "maps": {
      if (c.mapsStatus === "skipped") {
        return de
          ? "Der Google-Maps-Abgleich wurde übersprungen (kein APIFY_TOKEN und keine manuellen Maps-Daten). Tipp: Unter „Optionale Google-Maps-Daten“ Name, Adresse und Telefon eintragen und erneut prüfen."
          : "The Google Maps check was skipped (no APIFY_TOKEN and no manual Maps data). Tip: enter name, address and phone under “Optional Google Maps details” and run the audit again.";
      }
      const rows = c.result.audit.napDiff || [];
      const lines = rows.map((n) => "• " + n.field + ": Maps „" + (n.mapsValue || "—") + "“ vs. Website „" + (n.websiteValue || "—") + "“ → " + n.status.replace(/_/g, " "));
      return (
        (de
          ? "Google-Maps-Abgleich (" + c.mapsStatus + "): " + c.napProblems.length + " Abweichung(en).\n"
          : "Google Maps match (" + c.mapsStatus + "): " + c.napProblems.length + " mismatch(es).\n") +
        lines.join("\n") +
        (c.napProblems.length
          ? de
            ? "\n\nName, Adresse und Telefon sollten auf Website und Google Maps exakt gleich sein — das stärkt das lokale Ranking."
            : "\n\nName, address and phone should match exactly on the website and Google Maps — this strengthens local ranking."
          : "")
      );
    }
    case "pdf":
      return de
        ? "Klicke auf „Inhaber-Report als PDF drucken“ oder öffne „Berichte (Inhaber & Techniker)“ → „Druckansicht / PDF“. Im Druckdialog einfach „Als PDF speichern“ wählen. Den Techniker-Bericht gibt es dort ebenfalls."
        : "Click “Print Owner Report as PDF” or open “Reports (Owner & Tech)” → “Printable / PDF”. In the print dialog choose “Save as PDF”. The Technician Report is available there too.";
    case "mobile": {
      if (!c.mobileIssues.length) return de ? "Mobil-Anrufe und mobile Darstellung sehen gut aus." : "Mobile calls and mobile layout look good.";
      return (de ? "Mobil-Punkte:\n" : "Mobile items:\n") + listIssues(c.mobileIssues, de) + (de ? "\n\nDen fertigen Handy-Anrufbutton findest du unter „Code-Fixes“." : "\n\nThe ready mobile call button is under “Code Fixes”.");
    }
    case "seo": {
      const seo = c.issues.filter((i) => issueMatchesFocus(i, "seo"));
      if (!seo.length) return de ? "SEO & KI-Sichtbarkeit sehen gut aus." : "SEO & AI visibility look good.";
      return (de ? "SEO- & Sichtbarkeits-Punkte:\n" : "SEO & visibility items:\n") + listIssues(seo, de, 6);
    }
    case "priority": {
      const top = c.issues.slice(0, 3);
      if (!top.length) return de ? "Es gibt keine dringenden Fixes — die Website ist in gutem Zustand." : "There are no urgent fixes — the website is in good shape.";
      const first = top[0];
      const fix = c.result.fixes.prioritizedFixes?.[0];
      return (
        (de ? "Der wichtigste Fix zuerst: " + title(first, de) + ".\n" : "The most important fix first: " + title(first, de) + ".\n") +
        (de ? first.ownerExplanation || first.explanation : first.explanation) +
        (fix?.action ? "\n" + (de ? "Empfohlene Aktion" : "Recommended action") + ": " + fix.action : "") +
        (top.length > 1 ? (de ? "\n\nDanach:\n" : "\n\nThen:\n") + listIssues(top.slice(1), de) : "")
      );
    }
    default: {
      const summary = buildAgentSummary(stored, lang).replace(/ (Wie kann ich dir weiterhelfen\?|How can I help next\?)$/, "");
      const extra = c.result.fixes.executiveSummary ? "\n\n" + c.result.fixes.executiveSummary : "";
      const hint = de
        ? "\n\nFrag mich z. B. nach dem wichtigsten Fix, Impressum/DSGVO, CVEs, Google Maps oder einer E-Mail an den Inhaber."
        : "\n\nAsk me e.g. about the top fix, Impressum/GDPR, CVEs, Google Maps, or an email to the owner.";
      return summary + extra + hint;
    }
  }
}

function fallbackActions(stored: StoredAudit, message: string, lang: AppLang, focus: AuditFocus[]): AgentAction[] {
  const c = buildCtx(stored, lang, focus);
  const intent = detectIntent(message);
  const base = buildNextSteps(stored, lang, focus);
  if (intent === "priority" || intent === "summary") return base;
  const ids: AgentAction["id"][] = [];
  if (intent !== "email") ids.push("owner_email");
  if (intent !== "pdf") ids.push("owner_pdf");
  ids.push("priority");
  const extra = ids.map((id) => makeAction(id, c));
  const merged = [...extra, ...base].filter((a, i, arr) => arr.findIndex((x) => x.id === a.id) === i);
  return merged.slice(0, 3);
}

function compactContext(c: Ctx) {
  const r = c.result;
  return {
    url: c.url,
    businessName: c.businessName,
    city: c.city,
    score: c.score,
    grade: c.grade,
    categories: r.audit.categories.map((x) => ({ label: x.label, score: x.score })),
    issues: c.issues.slice(0, 12).map((i) => ({
      id: i.id,
      severity: i.severity,
      category: i.category,
      title: i.title,
      ownerTitle: i.ownerTitle,
      explanation: i.explanation,
      ownerExplanation: i.ownerExplanation,
    })),
    legalChecklist: r.fixes.dachChecklist,
    securityAdvisories: c.cves.slice(0, 6).map((s) => ({
      component: s.component,
      version: s.version,
      severity: s.severity,
      cveIds: s.cveIds,
      ownerSummary: s.ownerSummary,
      recommendation: s.recommendation,
    })),
    mapsStatus: c.mapsStatus,
    napDiff: r.audit.napDiff,
    executiveSummary: r.fixes.executiveSummary,
    prioritizedFixes: r.fixes.prioritizedFixes,
    focus: c.focus,
  };
}

const KNOWN_ACTIONS: AgentAction["id"][] = [
  "legal_fix",
  "legal_explain",
  "owner_pdf",
  "tech_fixes",
  "explain_cve",
  "maps_explain",
  "find_similar",
  "priority",
  "owner_email",
];

export async function answerAgentChat(req: AgentChatRequest): Promise<AgentChatResponse> {
  const lang: AppLang = req.lang === "en" ? "en" : "de";
  const message = String(req.message || "").trim().slice(0, 2000);
  let stored: StoredAudit | undefined = req.auditId ? auditStore.get(req.auditId) : undefined;
  if (!stored && isFullAudit(req.auditContext)) {
    stored = { result: req.auditContext, city: req.auditContext.city, businessName: req.auditContext.businessName };
  }
  if (!stored && auditStore.size) {
    stored = Array.from(auditStore.values()).pop();
  }

  if (!stored) {
    return {
      reply:
        lang === "de"
          ? "Ich habe noch keinen Audit-Kontext. Starte zuerst eine Website-Prüfung, dann beantworte ich deine Fragen zu den Ergebnissen."
          : "I don't have an audit context yet. Run a website audit first, then I can answer questions about the results.",
      suggestedActions: [],
      mode: "fallback",
    };
  }

  const reqFocus = parseFocus(req.focus);
  const focus = reqFocus.length ? reqFocus : stored.result.focus || [];
  const auditId = stored.result.runId;
  const apiKey = process.env.XAI_API_KEY?.trim();
  const model = process.env.GROK_MODEL?.trim() || "grok-4.3";

  if (apiKey) {
    try {
      const c = buildCtx(stored, lang, focus);
      const res = await fetch("https://api.x.ai/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          temperature: 0.3,
          response_format: { type: "json_object" },
          messages: [
            {
              role: "system",
              content:
                (lang === "de"
                  ? "Du bist der SiteRadar Agent, ein freundlicher Website-Berater für lokale Betriebe in Österreich/DACH. Antworte kurz (max. 180 Wörter), konkret und nur auf Basis des Audit-Kontexts. Erfinde keine Fakten. "
                  : "You are the SiteRadar Agent, a friendly website consultant for local businesses. Answer briefly (max 180 words), concretely, and only based on the audit context. Do not invent facts. ") +
                'Return strict JSON: {"reply": string, "suggestedActions": array of up to 3 ids from ["legal_fix","legal_explain","owner_pdf","tech_fixes","explain_cve","maps_explain","find_similar","priority","owner_email"]}. Use plain text with line breaks in reply.',
            },
            {
              role: "user",
              content: "AUDIT CONTEXT:\n" + JSON.stringify(compactContext(c)) + "\n\nQUESTION:\n" + message,
            },
          ],
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (res.ok) {
        const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
        const content = data.choices?.[0]?.message?.content;
        if (content) {
          const parsed = JSON.parse(content) as { reply?: string; suggestedActions?: unknown[] };
          if (parsed.reply && parsed.reply.trim()) {
            const ids = (Array.isArray(parsed.suggestedActions) ? parsed.suggestedActions : [])
              .map((x) => String(x) as AgentAction["id"])
              .filter((x, i, arr) => KNOWN_ACTIONS.includes(x) && arr.indexOf(x) === i)
              .slice(0, 3);
            const suggestedActions = ids.length ? ids.map((id) => makeAction(id, c)) : fallbackActions(stored!, message, lang, focus);
            return { reply: parsed.reply.trim(), suggestedActions, mode: "grok", model, auditId };
          }
        }
      }
      logger.warn("agent", "Grok agent chat returned HTTP " + res.status + "; using fallback");
    } catch (err) {
      logger.warn("agent", "Grok agent chat failed (" + (err instanceof Error ? err.message : "error") + "); using fallback");
    }
  }

  return {
    reply: fallbackReply(stored, message, lang, focus),
    suggestedActions: fallbackActions(stored, message, lang, focus),
    mode: "fallback",
    auditId,
  };
}
