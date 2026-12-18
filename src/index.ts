import "dotenv/config";
import crypto from "crypto";
import path from "path";
import express, { Request, Response } from "express";
import { crawlSite } from "./crawler";
import { lookupGoogleMaps } from "./googleMaps";
import { runAudit } from "./auditor";
import { runPassiveCveCheck } from "./cveCheck";
import { generateFixes } from "./fixer";
import { buildDualReports } from "./reports";
import { discoverAndAuditLeads } from "./leads";
import { logger } from "./logger";
import { finishTrace, recordSpan, startTrace } from "./tracing";
import { answerAgentChat, enrichAuditResult, parseFocus } from "./agentChat";
import {
  AgentChatRequest,
  AgentNarrationEvent,
  AgentStepEvent,
  AppLang,
  AuditFocus,
  AuditRequest,
  DemoPreset,
  FullAuditResponse,
  LeadDiscoveryRequest,
  LeadSearchPreferences,
  ManualMapsInput,
  PartnerFooter,
} from "./types";

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(express.json({ limit: "2mb" }));
app.use(express.static(path.join(__dirname, "..", "public")));

const DEMO_PRESETS: DemoPreset[] = [
  {
    id: "mfjs",
    label: "mfjs.at",
    subtitle: "Austrian Personal / Dev Site (Live)",
    url: "https://www.mfjs.at",
    businessName: "MFJS",
    city: "Wien",
    demoMapsFallback: {
      name: "MFJS Web & IT",
      address: "Welthandelsplatz 1, 1020 Wien",
      phone: "+43 1 5550199",
      hours: "Mo–Fr: 09:00–18:00",
      website: "https://www.mfjs.at",
      rating: 4.9,
      reviewCount: 18,
      category: "Software & Web Services",
    },
  },
  {
    id: "cafe-sperl",
    label: "Café Sperl (1060 Wien)",
    subtitle: "Classic Vienna Coffeehouse SME",
    url: "https://www.cafesperl.at",
    businessName: "Café Sperl",
    city: "1060 Wien",
    demoMapsFallback: {
      name: "Café Sperl",
      address: "Gumpendorfer Straße 11, 1060 Wien",
      phone: "+43 1 5864158",
      hours: "Mo–Sa: 07:00–22:00 | So: 10:00–20:00",
      website: "https://www.cafesperl.at",
      rating: 4.5,
      reviewCount: 3820,
      category: "Café",
    },
  },
  {
    id: "schweizerhaus",
    label: "Schweizerhaus (1020 Wien)",
    subtitle: "Iconic Prater Restaurant SME",
    url: "https://www.schweizerhaus.at",
    businessName: "Schweizerhaus",
    city: "1020 Wien",
    demoMapsFallback: {
      name: "Schweizerhaus",
      address: "Prater 116, 1020 Wien",
      phone: "+43 1 7280152",
      hours: "Mo–So: 11:00–23:00",
      website: "https://www.schweizerhaus.at",
      rating: 4.4,
      reviewCount: 14200,
      category: "Austrian Restaurant",
    },
  },
];

function parseLang(raw: unknown): AppLang {
  return raw === "en" ? "en" : "de";
}

function findPresetFallback(url: string): ManualMapsInput | undefined {
  const clean = url.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
  const match = DEMO_PRESETS.find((p) => {
    const pClean = p.url.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
    return pClean === clean;
  });
  return match?.demoMapsFallback;
}

function parseBool(raw: unknown): boolean {
  return raw === true || raw === "true" || raw === "1" || raw === "on";
}

async function executeAuditPipeline(
  reqBody: AuditRequest,
  emitStep?: (ev: AgentStepEvent) => void,
  emitNarration?: (ev: AgentNarrationEvent) => void
): Promise<FullAuditResponse> {
  const runId = crypto.randomUUID();
  const lang = parseLang(reqBody.lang);
  const isDe = lang === "de";
  const steps: AgentStepEvent[] = [];
  logger.info("audit", `Starting audit for ${reqBody.url} (lang=${lang}, business="${reqBody.businessName || ""}", city="${reqBody.city || ""}")`);

  const trace = startTrace("siteradar-audit", {
    url: reqBody.url,
    businessName: reqBody.businessName,
    city: reqBody.city,
    lang,
  });

  const pushStep = (step: string, status: AgentStepEvent["status"], message: string, durationMs?: number) => {
    const ev: AgentStepEvent = {
      step,
      status,
      message,
      timestamp: new Date().toISOString(),
      ...(durationMs !== undefined ? { durationMs } : {}),
    };
    steps.push(ev);
    emitStep?.(ev);
    logger.info("audit", `[${step}] ${message}${durationMs !== undefined ? ` (${durationMs} ms)` : ""}`);
  };

  const narrate = (phase: AgentNarrationEvent["phase"], status: AgentNarrationEvent["status"], message: string) => {
    const ev: AgentNarrationEvent = { phase, status, message, timestamp: new Date().toISOString() };
    emitNarration?.(ev);
    logger.info("agent", `[${phase}] ${message}`);
  };

  const focus: AuditFocus[] = parseFocus(reqBody.focus);
  const demoMode = parseBool(reqBody.demoMode);

  // Step 1: Discover & Crawl (max 5 pages)
  const crawlStartIso = new Date().toISOString();
  const crawlT0 = Date.now();
  pushStep(
    "crawl",
    "running",
    isDe ? `Prüfe Startseite, Impressum & Kontakt auf ${reqBody.url}...` : `Checking homepage and legal/contact pages on ${reqBody.url}...`
  );
  narrate(
    "crawl",
    "running",
    (isDe ? `Ich starte den Crawl für ${reqBody.url}…` : `Starting crawl for ${reqBody.url}…`) +
      (demoMode ? (isDe ? " (Demo-Modus: schneller Direkt-Crawl)" : " (Demo mode: fast direct crawl)") : "")
  );
  const crawl = await crawlSite(
    reqBody.url,
    (msg) => {
      pushStep("crawl", "running", msg);
    },
    { directOnly: demoMode }
  );
  const crawlMs = Date.now() - crawlT0;
  recordSpan(trace, "crawl-site", crawlStartIso, new Date().toISOString(), { url: reqBody.url }, {
    provider: crawl.provider,
    pagesCrawled: crawl.pages.length,
  });
  pushStep(
    "crawl",
    "done",
    isDe
      ? `${crawl.pages.length} Seite(n) geprüft via ${crawl.provider} (${crawl.pages.map((p) => p.role).join(", ")})`
      : `Checked ${crawl.pages.length} page(s) via ${crawl.provider} (${crawl.pages.map((p) => p.role).join(", ")})`,
    crawlMs
  );
  narrate(
    "crawl",
    "done",
    isDe
      ? `${crawl.pages.length} Seiten gecrawlt (Provider: ${crawl.provider}). Prüfe Impressum, DSGVO, SEO & Mobil…`
      : `Crawled ${crawl.pages.length} page(s) (Provider: ${crawl.provider}). Checking Impressum, GDPR, SEO & mobile…`
  );

  // Step 2: Google Maps Match
  const mapsStartIso = new Date().toISOString();
  const mapsT0 = Date.now();
  pushStep(
    "maps",
    "running",
    isDe ? "Vergleiche Website-Daten mit Google Maps / Brancheneintrag..." : "Comparing website details with Google Maps listing..."
  );
  narrate(
    "maps",
    "running",
    isDe
      ? "Gleiche Name, Adresse & Telefonnummer mit Google Maps ab…"
      : "Cross-checking name, address & phone number with Google Maps…"
  );
  const demoFallback = findPresetFallback(crawl.rootUrl);
  const maps = await lookupGoogleMaps({
    businessName: reqBody.businessName,
    city: reqBody.city,
    websiteUrl: crawl.rootUrl,
    manualMaps: reqBody.manualMaps,
    demoFallback,
    preferDemoFallback: demoMode,
  });
  const mapsMs = Date.now() - mapsT0;
  recordSpan(trace, "google-maps-lookup", mapsStartIso, new Date().toISOString(), { query: maps.query }, {
    status: maps.status,
    provider: maps.provider,
  });
  pushStep(
    "maps",
    maps.status === "skipped" ? "warn" : "done",
    maps.status === "live"
      ? isDe ? `Live Google-Maps-Eintrag gefunden: ${maps.name || maps.query}` : `Matched live Google Maps listing: ${maps.name || maps.query}`
      : maps.status === "manual"
        ? isDe ? "Branchendaten für Abgleich geladen" : "Loaded listing details for comparison"
        : maps.status === "demo-mock"
          ? isDe ? "Demo-Branchendaten für Abgleich geladen" : "Loaded preset Google Maps snapshot for Business Info Match"
          : isDe ? "Google-Maps-Abgleich übersprungen (APIFY_TOKEN oder manuelle Eingabe)" : "Google Maps check skipped (add APIFY_TOKEN or enter Maps info manually)",
    mapsMs
  );

  narrate(
    "maps",
    maps.status === "skipped" ? "warn" : "done",
    maps.status === "live"
      ? isDe ? `Google-Maps-Eintrag gefunden: ${maps.name || maps.query}.` : `Google Maps listing matched: ${maps.name || maps.query}.`
      : maps.status === "manual"
        ? isDe ? "Manuelle Branchendaten für den Abgleich übernommen." : "Using manually entered listing details for the match."
        : maps.status === "demo-mock"
          ? isDe ? "Demo-Branchendaten für den Google-Maps-Abgleich geladen." : "Loaded preset Google Maps snapshot for the match."
          : isDe ? "Kein Google-Maps-Eintrag verfügbar — Abgleich übersprungen." : "No Google Maps listing available — match skipped."
  );

  // Step 3: Health Score & Checks
  const auditStartIso = new Date().toISOString();
  const auditT0 = Date.now();
  pushStep(
    "audit",
    "running",
    isDe ? "Bewerte Recht & Vertrauen, Google Maps, Sichtbarkeit & Mobilfreundlichkeit..." : "Scoring Legal & Trust, Google Maps Match, Google/AI visibility, and Mobile usability..."
  );
  const audit = runAudit(crawl, maps, lang);
  narrate(
    "cve",
    "running",
    isDe
      ? "Prüfe erkannte Bibliotheken passiv gegen OSV.dev auf bekannte CVEs…"
      : "Passively checking detected libraries against OSV.dev for known CVEs…"
  );
  audit.securityAdvisories = await runPassiveCveCheck(crawl.pages[0], lang);
  narrate(
    "cve",
    audit.securityAdvisories.length ? "warn" : "done",
    audit.securityAdvisories.length
      ? isDe
        ? `${audit.securityAdvisories.length} Sicherheits-/Update-Hinweis(e) gefunden.`
        : `Found ${audit.securityAdvisories.length} security/update advisory(ies).`
      : isDe
        ? "Keine bekannten CVEs in den erkannten Bibliotheken gefunden."
        : "No known CVEs found in the detected libraries."
  );
  const auditMs = Date.now() - auditT0;
  recordSpan(trace, "run-audit", auditStartIso, new Date().toISOString(), { pages: crawl.pages.length }, {
    overallScore: audit.overallScore,
    issues: audit.issues.length,
  });
  pushStep(
    "audit",
    "done",
    isDe
      ? `Gesamtwert: ${audit.overallScore}/100 (Note ${audit.grade}) — ${audit.issues.length} Verbesserungspunkt(e)`
      : `Health Score: ${audit.overallScore}/100 (Grade ${audit.grade}) — ${audit.issues.length} improvement(s) found`,
    auditMs
  );
  const criticalCount = audit.issues.filter((i) => i.severity === "critical").length;
  narrate(
    "score",
    "done",
    isDe
      ? `Score: ${audit.overallScore}/100 — ${criticalCount} kritische(s) Problem(e) gefunden (${audit.issues.length} insgesamt, Note ${audit.grade}).`
      : `Score: ${audit.overallScore}/100 — ${criticalCount} critical issue(s) found (${audit.issues.length} total, Grade ${audit.grade}).`
  );

  // Step 4: Fix Patches + Dual Reports
  const fixStartIso = new Date().toISOString();
  const fixT0 = Date.now();
  pushStep(
    "fix",
    "running",
    isDe ? "Erstelle Inhaber-Bericht, Techniker-Bericht & fertige Lösungen..." : "Creating Owner Report, Technician Report & copy-ready fix patches..."
  );
  narrate(
    "fix",
    "running",
    isDe
      ? "Generiere fertige Code-Fixes und Inhaber-/Techniker-Berichte (Grok / Fallback)…"
      : "Generating copy-ready code fixes and Owner/Technician reports (Grok / fallback)…"
  );
  const fixes = await generateFixes(crawl, maps, audit, lang);
  const reports = buildDualReports(crawl, maps, audit, fixes, reqBody.partner, lang);
  const fixMs = Date.now() - fixT0;
  recordSpan(trace, "generate-fixes", fixStartIso, new Date().toISOString(), { issues: audit.issues.length }, {
    generator: fixes.generator,
    model: fixes.model,
  });
  pushStep(
    "fix",
    "done",
    fixes.generator === "grok"
      ? isDe ? `Inhaber- & Techniker-Bericht fertig via Grok (${fixes.model})` : `Owner & Technician reports ready via Grok (${fixes.model})`
      : isDe ? "Inhaber-Bericht, Techniker-Bericht & Code-Lösungen fertig" : "Owner Report, Technician Report & copy-ready fix patches ready",
    fixMs
  );

  pushStep("complete", "done", isDe ? "SiteRadar-Bericht fertig." : "SiteRadar report ready.");
  finishTrace(trace, {
    overallScore: audit.overallScore,
    grade: audit.grade,
    issuesCount: audit.issues.length,
    fixGenerator: fixes.generator,
  });

  const result = enrichAuditResult(
    {
      runId,
      auditedAt: new Date().toISOString(),
      lang,
      url: crawl.rootUrl,
      crawl,
      maps,
      audit,
      fixes,
      reports,
      steps,
    },
    { city: reqBody.city?.trim() || undefined, businessName: reqBody.businessName?.trim() || undefined, focus, demoMode }
  );
  narrate("done", "done", isDe ? "Audit abgeschlossen — meine nächsten Schritte findest du unten." : "Audit complete — see my suggested next steps below.");
  return result;
}

app.get("/api/health", (_req: Request, res: Response) => {
  res.json({
    ok: true,
    service: "siteradar",
    providers: {
      grok: Boolean(process.env.XAI_API_KEY?.trim()),
      olostep: Boolean(process.env.OLOSTEP_API_KEY?.trim()),
      apify: Boolean(process.env.APIFY_TOKEN?.trim()),
      openstreetmap: true,
      langfuse: Boolean(process.env.LANGFUSE_PUBLIC_KEY?.trim() && process.env.LANGFUSE_SECRET_KEY?.trim()),
    },
    timestamp: new Date().toISOString(),
  });
});

app.get("/api/presets", (_req: Request, res: Response) => {
  res.json({ presets: DEMO_PRESETS });
});

function getActiveProviders() {
  return {
    grok: Boolean(process.env.XAI_API_KEY?.trim()),
    olostep: Boolean(process.env.OLOSTEP_API_KEY?.trim()),
    apify: Boolean(process.env.APIFY_TOKEN?.trim()),
    openstreetmap: true,
    langfuse: Boolean(process.env.LANGFUSE_PUBLIC_KEY?.trim() && process.env.LANGFUSE_SECRET_KEY?.trim()),
  };
}

app.get("/api/debug/logs", (_req: Request, res: Response) => {
  const logs = logger.getRecent();
  const lines = logs.map((l) => `[${l.timestamp}] [${l.level}] [${l.scope}] ${l.message}`);
  res.json({
    filePath: logger.getLogFilePath(),
    count: logs.length,
    lines,
    logs,
    providers: getActiveProviders(),
  });
});

app.get("/api/debug/logs/download", (_req: Request, res: Response) => {
  const content = logger.readLogFile() || logger.getRecent().map((l) => `[${l.timestamp}] [${l.level}] [${l.scope}] ${l.message}`).join("\n");
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="siteradar-debug.log"');
  res.send(content + "\n");
});

app.post("/api/audit", async (req: Request, res: Response) => {
  try {
    const body = req.body as AuditRequest;
    if (!body?.url || typeof body.url !== "string") {
      res.status(400).json({ error: "Missing required field: url" });
      return;
    }
    const result = await executeAuditPipeline(body);
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Audit failed";
    logger.error("audit", `POST /api/audit failed: ${message}`);
    res.status(500).json({ error: message });
  }
});

app.get("/api/audit/stream", async (req: Request, res: Response) => {
  const url = String(req.query.url || "").trim();
  if (!url) {
    res.status(400).json({ error: "Missing required query param: url" });
    return;
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const sendEvent = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  let manualMaps: ManualMapsInput | undefined;
  if (typeof req.query.manualMaps === "string" && req.query.manualMaps.trim()) {
    try {
      manualMaps = JSON.parse(req.query.manualMaps) as ManualMapsInput;
    } catch {
      // ignore
    }
  }

  const auditReq: AuditRequest = {
    url,
    businessName: typeof req.query.businessName === "string" ? req.query.businessName : undefined,
    city: typeof req.query.city === "string" ? req.query.city : undefined,
    lang: parseLang(req.query.lang),
    manualMaps,
    focus: parseFocus(req.query.focus),
    demoMode: parseBool(req.query.demoMode),
  };

  try {
    const result = await executeAuditPipeline(
      auditReq,
      (step) => sendEvent("step", step),
      (n) => sendEvent("narration", n)
    );
    sendEvent("result", result);
    res.end();
  } catch (err) {
    const message = err instanceof Error ? err.message : "Audit failed";
    logger.error("audit", `GET /api/audit/stream failed: ${message}`);
    sendEvent("error", { error: message });
    res.end();
  }
});

function startSse(res: Response) {
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();
  return (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
}

/** POST /api/audit/stream — full AuditRequest JSON body, live SSE narration via fetch + ReadableStream. */
app.post("/api/audit/stream", async (req: Request, res: Response) => {
  const body = (req.body || {}) as AuditRequest;
  if (!body.url || typeof body.url !== "string") {
    res.status(400).json({ error: "Missing required field: url" });
    return;
  }
  const sendEvent = startSse(res);
  try {
    const result = await executeAuditPipeline(
      body,
      (step) => sendEvent("step", step),
      (n) => sendEvent("narration", n)
    );
    sendEvent("result", result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Audit failed";
    logger.error("audit", `POST /api/audit/stream failed: ${message}`);
    sendEvent("error", { error: message });
  }
  res.end();
});

app.post("/api/agent/chat", async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as AgentChatRequest;
    if (!body.message || typeof body.message !== "string" || !body.message.trim()) {
      res.status(400).json({ error: "Missing required field: message" });
      return;
    }
    const reply = await answerAgentChat(body);
    res.json(reply);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Agent chat failed";
    logger.error("agent", `POST /api/agent/chat failed: ${message}`);
    res.status(500).json({ error: message });
  }
});

async function probeKey(url: string, headers: Record<string, string>): Promise<"valid" | "invalid" | "unknown"> {
  try {
    const r = await fetch(url, { headers, signal: AbortSignal.timeout(6000) });
    if (r.ok) return "valid";
    if (r.status === 401 || r.status === 403) return "invalid";
    return "unknown";
  } catch {
    return "unknown";
  }
}

/** Tool status: reports only configured/missing (+ optional validity), never any secret value or prefix. */
app.get("/api/settings/status", async (req: Request, res: Response) => {
  const xai = process.env.XAI_API_KEY?.trim();
  const apify = process.env.APIFY_TOKEN?.trim();
  const olostep = process.env.OLOSTEP_API_KEY?.trim();
  const verify = parseBool(req.query.verify);
  const [xaiCheck, apifyCheck, olostepCheck] = verify
    ? await Promise.all([
        xai ? probeKey("https://api.x.ai/v1/models", { Authorization: `Bearer ${xai}` }) : Promise.resolve(undefined),
        apify ? probeKey("https://api.apify.com/v2/users/me", { Authorization: `Bearer ${apify}` }) : Promise.resolve(undefined),
        olostep ? probeKey("https://api.olostep.com/v1/batches", { Authorization: `Bearer ${olostep}` }) : Promise.resolve(undefined),
      ])
    : [undefined, undefined, undefined];
  const entry = (v: string | undefined, check?: "valid" | "invalid" | "unknown") => ({
    configured: Boolean(v),
    status: v ? "configured" : "missing",
    ...(check ? { validity: check } : {}),
  });
  res.json({
    ok: true,
    tools: {
      grok: { ...entry(xai, xaiCheck), envVar: "XAI_API_KEY", model: process.env.GROK_MODEL?.trim() || "grok-4.3" },
      apify: { ...entry(apify, apifyCheck), envVar: "APIFY_TOKEN" },
      olostep: { ...entry(olostep, olostepCheck), envVar: "OLOSTEP_API_KEY" },
      openstreetmap: { configured: true, status: "configured", envVar: null },
      langfuse: {
        configured: Boolean(process.env.LANGFUSE_PUBLIC_KEY?.trim() && process.env.LANGFUSE_SECRET_KEY?.trim()),
        status: process.env.LANGFUSE_PUBLIC_KEY?.trim() && process.env.LANGFUSE_SECRET_KEY?.trim() ? "configured" : "missing",
        envVar: "LANGFUSE_PUBLIC_KEY / LANGFUSE_SECRET_KEY",
      },
    },
    grokModel: process.env.GROK_MODEL?.trim() || "grok-4.3",
    verified: verify,
    timestamp: new Date().toISOString(),
  });
});

app.post("/api/reports/render", (req: Request, res: Response) => {
  try {
    const { crawl, maps, audit, fixes, partner, lang } = req.body as {
      crawl: FullAuditResponse["crawl"];
      maps: FullAuditResponse["maps"];
      audit: FullAuditResponse["audit"];
      fixes: FullAuditResponse["fixes"];
      partner?: PartnerFooter;
      lang?: AppLang;
    };
    if (!crawl || !maps || !audit || !fixes) {
      res.status(400).json({ error: "Missing audit payload for report rendering" });
      return;
    }
    const reports = buildDualReports(crawl, maps, audit, fixes, partner, parseLang(lang));
    res.json({ reports });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to render reports";
    logger.error("reports", message);
    res.status(500).json({ error: message });
  }
});

app.post("/api/leads/discover", async (req: Request, res: Response) => {
  try {
    const body = req.body as LeadDiscoveryRequest;
    if (!body?.location || !body?.branch) {
      res.status(400).json({ error: "Both location and branch are required" });
      return;
    }
    const result = await discoverAndAuditLeads(body, (a) => executeAuditPipeline(a));
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Lead discovery failed";
    logger.error("leads", `POST /api/leads/discover failed: ${message}`);
    res.status(500).json({ error: message });
  }
});

app.get("/api/leads/stream", async (req: Request, res: Response) => {
  const location = String(req.query.location || "").trim();
  const branch = String(req.query.branch || "").trim();
  const limit = Number(req.query.limit || 5);
  const lang = parseLang(req.query.lang);
  let preferences: LeadSearchPreferences | undefined;
  if (typeof req.query.preferences === "string" && req.query.preferences.trim()) {
    try {
      preferences = JSON.parse(req.query.preferences) as LeadSearchPreferences;
    } catch {
      // ignore invalid JSON
    }
  }

  if (!location || !branch) {
    res.status(400).json({ error: "Both location and branch query params are required" });
    return;
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const sendEvent = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const result = await discoverAndAuditLeads(
      { location, branch, limit, lang, preferences },
      (a) => executeAuditPipeline(a),
      (message) => {
        sendEvent("progress", { message, timestamp: new Date().toISOString() });
      }
    );
    sendEvent("result", result);
    res.end();
  } catch (err) {
    const message = err instanceof Error ? err.message : "Lead discovery failed";
    logger.error("leads", `GET /api/leads/stream failed: ${message}`);
    sendEvent("error", { error: message });
    res.end();
  }
});

app.listen(PORT, () => {
  const p = {
    Grok: process.env.XAI_API_KEY?.trim() ? "on" : "off",
    Olostep: process.env.OLOSTEP_API_KEY?.trim() ? "on" : "off",
    Apify: process.env.APIFY_TOKEN?.trim() ? "on" : "off",
    OpenStreetMap: "on",
    Langfuse: process.env.LANGFUSE_PUBLIC_KEY?.trim() && process.env.LANGFUSE_SECRET_KEY?.trim() ? "on" : "off",
  };
  logger.info("server", `SiteRadar running at http://localhost:${PORT}`);
  logger.info(
    "server",
    `Providers: Grok=${p.Grok} | Olostep=${p.Olostep} | Apify=${p.Apify} | OpenStreetMap=${p.OpenStreetMap} | Langfuse=${p.Langfuse}`
  );
});
