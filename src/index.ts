import "dotenv/config";
import crypto from "crypto";
import path from "path";
import express, { Request, Response } from "express";
import { crawlSite } from "./crawler";
import { lookupGoogleMaps } from "./googleMaps";
import { runAudit } from "./auditor";
import { generateFixes } from "./fixer";
import { finishTrace, recordSpan, startTrace } from "./tracing";
import {
  AgentStepEvent,
  AuditRequest,
  DemoPreset,
  FullAuditResponse,
  ManualMapsInput,
} from "./types";

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(express.json({ limit: "1mb" }));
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

function findPresetFallback(url: string): ManualMapsInput | undefined {
  const clean = url.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
  const match = DEMO_PRESETS.find((p) => {
    const pClean = p.url.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
    return pClean === clean;
  });
  return match?.demoMapsFallback;
}

async function executeAuditPipeline(
  reqBody: AuditRequest,
  emitStep?: (ev: AgentStepEvent) => void
): Promise<FullAuditResponse> {
  const runId = crypto.randomUUID();
  const steps: AgentStepEvent[] = [];
  const trace = startTrace("sme-website-audit", {
    url: reqBody.url,
    businessName: reqBody.businessName,
    city: reqBody.city,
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
  };

  // Step 1: Discover & Crawl (max 5 pages)
  const crawlStartIso = new Date().toISOString();
  const crawlT0 = Date.now();
  pushStep("crawl", "running", `Discovering & crawling up to 5 pages on ${reqBody.url}...`);
  const crawl = await crawlSite(reqBody.url, (msg) => {
    pushStep("crawl", "running", msg);
  });
  const crawlMs = Date.now() - crawlT0;
  recordSpan(trace, "crawl-site", crawlStartIso, new Date().toISOString(), { url: reqBody.url }, {
    provider: crawl.provider,
    pagesCrawled: crawl.pages.length,
  });
  pushStep(
    "crawl",
    "done",
    `Crawled ${crawl.pages.length} page(s) via ${crawl.provider} (${crawl.pages.map((p) => p.role).join(", ")})`,
    crawlMs
  );

  // Step 2: Google Maps NAP Cross-Check
  const mapsStartIso = new Date().toISOString();
  const mapsT0 = Date.now();
  pushStep("maps", "running", "Checking Google Maps listing for NAP & opening hours consistency...");
  const demoFallback = findPresetFallback(crawl.rootUrl);
  const maps = await lookupGoogleMaps({
    businessName: reqBody.businessName,
    city: reqBody.city,
    websiteUrl: crawl.rootUrl,
    manualMaps: reqBody.manualMaps,
    demoFallback,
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
      ? `Matched live Google Maps listing: ${maps.name || maps.query}`
      : maps.status === "manual"
        ? `Loaded manual Google Maps listing for NAP diff`
        : maps.status === "demo-mock"
          ? `Loaded preset Google Maps snapshot for NAP diff demo`
          : `Google Maps lookup skipped (no APIFY_TOKEN or manual data)`,
    mapsMs
  );

  // Step 3: DACH + Local SEO + Accessibility Audit
  const auditStartIso = new Date().toISOString();
  const auditT0 = Date.now();
  pushStep("audit", "running", "Running DACH compliance, Maps NAP diff, Local SEO & accessibility checks...");
  const audit = runAudit(crawl, maps);
  const auditMs = Date.now() - auditT0;
  recordSpan(trace, "run-audit", auditStartIso, new Date().toISOString(), { pages: crawl.pages.length }, {
    overallScore: audit.overallScore,
    issues: audit.issues.length,
  });
  pushStep(
    "audit",
    "done",
    `Scored ${audit.overallScore}/100 (Grade ${audit.grade}) — ${audit.issues.length} issue(s) identified`,
    auditMs
  );

  // Step 4: Grok Fix Generator
  const fixStartIso = new Date().toISOString();
  const fixT0 = Date.now();
  pushStep(
    "fix",
    "running",
    process.env.XAI_API_KEY
      ? "Synthesizing prioritized business fixes & copy-ready patches with Grok..."
      : "Generating prioritized fixes & copy-ready HTML/JSON-LD patches..."
  );
  const fixes = await generateFixes(crawl, maps, audit);
  const fixMs = Date.now() - fixT0;
  recordSpan(trace, "generate-fixes", fixStartIso, new Date().toISOString(), { issues: audit.issues.length }, {
    generator: fixes.generator,
    model: fixes.model,
  });
  pushStep(
    "fix",
    "done",
    fixes.generator === "grok"
      ? `Generated AI executive summary & patches via Grok (${fixes.model})`
      : "Generated copy-ready SEO, JSON-LD, DACH checklist & Markdown report",
    fixMs
  );

  pushStep("complete", "done", "Audit & Fix bundle ready.");
  finishTrace(trace, {
    overallScore: audit.overallScore,
    grade: audit.grade,
    issuesCount: audit.issues.length,
    fixGenerator: fixes.generator,
  });

  return {
    runId,
    auditedAt: new Date().toISOString(),
    url: crawl.rootUrl,
    crawl,
    maps,
    audit,
    fixes,
    steps,
  };
}

app.get("/api/health", (_req: Request, res: Response) => {
  res.json({
    ok: true,
    service: "sme-audit-agent",
    providers: {
      grok: Boolean(process.env.XAI_API_KEY?.trim()),
      olostep: Boolean(process.env.OLOSTEP_API_KEY?.trim()),
      apify: Boolean(process.env.APIFY_TOKEN?.trim()),
      langfuse: Boolean(process.env.LANGFUSE_PUBLIC_KEY?.trim() && process.env.LANGFUSE_SECRET_KEY?.trim()),
    },
    timestamp: new Date().toISOString(),
  });
});

app.get("/api/presets", (_req: Request, res: Response) => {
  res.json({ presets: DEMO_PRESETS });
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
      // ignore invalid JSON
    }
  }

  const auditReq: AuditRequest = {
    url,
    businessName: typeof req.query.businessName === "string" ? req.query.businessName : undefined,
    city: typeof req.query.city === "string" ? req.query.city : undefined,
    manualMaps,
  };

  try {
    const result = await executeAuditPipeline(auditReq, (step) => {
      sendEvent("step", step);
    });
    sendEvent("result", result);
    res.end();
  } catch (err) {
    const message = err instanceof Error ? err.message : "Audit failed";
    sendEvent("error", { error: message });
    res.end();
  }
});

app.listen(PORT, () => {
  console.log(`SME Website Audit & Fix Agent running at http://localhost:${PORT}`);
});
