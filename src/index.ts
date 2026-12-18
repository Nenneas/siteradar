import "dotenv/config";
import crypto from "crypto";
import path from "path";
import express, { Request, Response } from "express";
import { crawlSite, syntheticPage } from "./crawler";
import {
  cleanInput,
  looksLikeWebsite,
  lookupBusinessInOsm,
  lookupBusinessOnMaps,
  OsmPlace,
} from "./inputResolver";
import { hasGrok, researchBusinessWithGrok } from "./grokResearch";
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
  CrawlResult,
  InputResolution,
  LeadDiscoveryRequest,
  LeadSearchPreferences,
  ManualMapsInput,
  PartnerFooter,
} from "./types";

const app = express();
const PORT = Number(process.env.PORT || 3000);

// Lightweight CORS so browser extensions (e.g. chrome-extension:// Side Panel) and other tabs can call the API.
app.use((req: Request, res: Response, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }
  next();
});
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


function researchCrawl(params: {
  url: string;
  label: string;
  mode: "no-website" | "unreachable";
  reason?: string;
  text: string;
  source: "grok" | "maps" | "osm" | "metadata";
  notes?: string[];
  base?: CrawlResult;
}): CrawlResult {
  const provider = params.source === "grok" ? "grok-research" : "unreachable-fallback";
  const page = syntheticPage(params.url, params.label, params.text);
  page.provider = provider;
  return {
    rootUrl: params.url,
    provider,
    pages: [page],
    discoveredLinks: [],
    durationMs: params.base?.durationMs || 0,
    warnings: [...(params.base?.warnings || []), ...(params.notes || [])],
    unreachable: true,
    unreachableReason: params.reason,
    fetchFailures: params.base?.fetchFailures,
    httpsBroken: params.base?.httpsBroken,
    researchMode: params.mode,
    researchSource: params.source,
    researchNotes: params.notes,
    inputLabel: params.label,
  };
}

function osmToMaps(place: OsmPlace, query: string): ManualMapsInput {
  return {
    name: place.name,
    address: place.address || place.displayName,
    phone: place.phone,
    website: place.website,
    category: place.category,
  };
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

  const pushStep = (step: string, status: AgentStepEvent["status"], message: string, durationMs?: number, detail?: string) => {
    const ev: AgentStepEvent = { step, status, message, timestamp: new Date().toISOString(), ...(durationMs !== undefined ? { durationMs } : {}), ...(detail ? { detail } : {}) };
    steps.push(ev);
    emitStep?.(ev);
  };

  const narrate = (phase: AgentNarrationEvent["phase"], status: AgentNarrationEvent["status"], message: string) => {
    const ev: AgentNarrationEvent = { phase, status, message, timestamp: new Date().toISOString() };
    emitNarration?.(ev);
    logger.info("agent", `[${phase}] ${message}`);
  };

  const focus: AuditFocus[] = parseFocus(reqBody.focus);
  const demoMode = parseBool(reqBody.demoMode);
  const fastBatch = parseBool(reqBody.fastBatch);

  // Step 0: Smart input resolution (URL/domain vs. business name)
  const originalInput = cleanInput(reqBody.url);
  const inputIsUrl = looksLikeWebsite(originalInput);
  let crawlTarget = originalInput;
  let resolvedMaps: ManualMapsInput | undefined;
  let osmPlace: OsmPlace | null = null;
  let preResearch: Awaited<ReturnType<typeof researchBusinessWithGrok>> = null;
  const resolution: InputResolution = {
    originalInput,
    kind: inputIsUrl ? "url" : "business-name",
    mode: "crawl",
  };
  let researchOnly: CrawlResult | null = null;
  const businessQuery = !inputIsUrl ? originalInput : reqBody.businessName?.trim() || originalInput;

  if (!inputIsUrl) {
    pushStep("resolve", "running", isDe ? "Keine direkte URL erkannt — suche Website für „" + originalInput + "“…" : 'No direct URL detected — looking for the website of "' + originalInput + '"…');
    narrate(
      "resolve",
      "running",
      isDe
        ? "Keine direkte URL erkannt — suche Website für „" + originalInput + "“ über Google Maps & Recherche…"
        : 'No direct URL detected — searching for the website of "' + originalInput + '" via Google Maps & research…'
    );
    let foundUrl: string | undefined;
    let via: InputResolution["resolvedVia"];

    if (!demoMode) {
      const mapsHit = await lookupBusinessOnMaps(businessQuery, reqBody.city);
      if (mapsHit) {
        resolvedMaps = {
          name: mapsHit.name,
          address: mapsHit.address,
          phone: mapsHit.phone,
          website: mapsHit.website,
          rating: mapsHit.rating,
          reviewCount: mapsHit.reviewCount,
          category: mapsHit.categories?.[0],
        };
        if (mapsHit.website && looksLikeWebsite(mapsHit.website)) {
          foundUrl = mapsHit.website;
          via = "google-maps";
        }
      }
      if (!foundUrl) {
        osmPlace = await lookupBusinessInOsm(businessQuery, reqBody.city);
        if (osmPlace && !resolvedMaps) resolvedMaps = osmToMaps(osmPlace, businessQuery);
        if (osmPlace?.website && looksLikeWebsite(osmPlace.website)) {
          foundUrl = osmPlace.website;
          via = "openstreetmap";
        }
      }
      if (!foundUrl && hasGrok()) {
        preResearch = await researchBusinessWithGrok({
          query: originalInput,
          businessName: businessQuery,
          city: reqBody.city,
          knownInfo: resolvedMaps ? { ...resolvedMaps } : osmPlace ? { ...osmPlace } : undefined,
          lang,
        });
        if (preResearch?.website) {
          foundUrl = preResearch.website;
          via = "grok";
        }
      }
    }

    if (foundUrl) {
      crawlTarget = foundUrl;
      resolution.resolvedUrl = foundUrl;
      resolution.resolvedVia = via;
      pushStep("resolve", "done", (isDe ? "Website gefunden: " : "Website found: ") + foundUrl + " (" + via + ")");
      narrate("resolve", "done", isDe ? "Website gefunden: " + foundUrl + " — starte jetzt den Crawl…" : "Website found: " + foundUrl + " — starting the crawl now…");
    } else {
      resolution.mode = "research-no-website";
      pushStep("resolve", "warn", isDe ? "Keine Website gefunden — erstelle Recherche-Audit (Google Maps / OpenStreetMap / Grok)." : "No website found — creating a research audit (Google Maps / OpenStreetMap / Grok).");
      narrate(
        "research",
        "warn",
        isDe
          ? "Keine Website für „" + originalInput + "“ gefunden — ich erstelle ein Recherche-Audit aus Google Maps, OpenStreetMap" + (hasGrok() ? " & Grok" : "") + "."
          : 'No website found for "' + originalInput + '" — creating a research audit from Google Maps, OpenStreetMap' + (hasGrok() ? " & Grok" : "") + "."
      );
      if (!preResearch && hasGrok() && !demoMode) {
        preResearch = await researchBusinessWithGrok({
          query: originalInput,
          businessName: businessQuery,
          city: reqBody.city,
          knownInfo: resolvedMaps ? { ...resolvedMaps } : osmPlace ? { ...osmPlace } : undefined,
          lang,
        });
      }
      const label = resolvedMaps?.name || osmPlace?.name || businessQuery;
      const place = resolvedMaps?.address || osmPlace?.address || osmPlace?.displayName || reqBody.city || "";
      const source: "grok" | "maps" | "osm" | "metadata" = preResearch ? "grok" : resolvedMaps && !osmPlace ? "maps" : osmPlace ? "osm" : "metadata";
      const text =
        preResearch?.summary ||
        (isDe
          ? label + (place ? " (" + place + ")" : "") + " — kein eigener Webauftritt gefunden."
          : label + (place ? " (" + place + ")" : "") + " — no own website found.");
      const notes = preResearch?.recommendations || [];
      let pseudo = "https://no-website.invalid/";
      researchOnly = researchCrawl({ url: pseudo, label, mode: "no-website", text, source, notes });
      resolution.note = isDe ? "Recherche-Audit ohne Website (Grok / Maps / OSM)" : "Research audit without website (Grok / Maps / OSM)";
    }
  }

  // Step 1: Discover & Crawl (max 5 pages)
  const crawlStartIso = new Date().toISOString();
  const crawlT0 = Date.now();
  let crawl: CrawlResult;
  if (researchOnly) {
    crawl = researchOnly;
  } else {
    pushStep(
      "crawl",
      "running",
      isDe ? "Prüfe Startseite, Impressum & Kontakt auf " + crawlTarget + "..." : "Checking homepage and legal/contact pages on " + crawlTarget + "..."
    );
    narrate(
      "crawl",
      "running",
      (isDe ? "Ich starte den Crawl für " + crawlTarget + "…" : "Starting crawl for " + crawlTarget + "…") +
        (demoMode ? (isDe ? " (Demo-Modus: schneller Direkt-Crawl)" : " (Demo mode: fast direct crawl)") : "")
    );
    try {
      crawl = await crawlSite(crawlTarget, (msg) => pushStep("crawl", "running", msg), { directOnly: demoMode || fastBatch });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      crawl = researchCrawl({ url: "https://unreachable.invalid/", label: crawlTarget, mode: "unreachable", reason: msg, text: "", source: "metadata" });
      crawl.rootUrl = crawlTarget;
    }

    if (crawl.unreachable) {
      const reason = crawl.unreachableReason || "fetch failed";
      resolution.mode = "research-unreachable";
      pushStep("crawl", "warn", isDe ? "Website direkt nicht erreichbar (" + reason + ")" : "Website not directly reachable (" + reason + ")");
      narrate(
        "research",
        "warn",
        isDe
          ? "Website direkt nicht erreichbar (" + reason + ") — starte automatische Grok- & Google-Maps-Recherche…"
          : "Website not directly reachable (" + reason + ") — starting automatic Grok & Google Maps research…"
      );
      let host = crawlTarget;
      try {
        host = new URL(crawl.rootUrl).hostname.replace(/^www\./, "");
      } catch {
        // keep
      }
      let research = preResearch;
      if (!research && hasGrok()) {
        research = await researchBusinessWithGrok({
          query: originalInput,
          businessName: reqBody.businessName,
          city: reqBody.city,
          url: crawlTarget,
          unreachableReason: reason,
          lang,
        });
      }
      if (!osmPlace && !research) {
        osmPlace = await lookupBusinessInOsm(reqBody.businessName?.trim() || host, reqBody.city);
        if (osmPlace && !resolvedMaps) resolvedMaps = osmToMaps(osmPlace, host);
      }
      const source: "grok" | "maps" | "osm" | "metadata" = research ? "grok" : osmPlace ? "osm" : "metadata";
      const text =
        research?.summary ||
        (osmPlace
          ? (isDe ? "OpenStreetMap-Eintrag: " : "OpenStreetMap entry: ") + (osmPlace.displayName || osmPlace.name || "")
          : isDe
            ? "Zur Domain " + host + " liegen aktuell keine weiteren öffentlichen Inhalte vor, da die Website nicht geladen werden konnte."
            : "No further public content is available for " + host + " because the website could not be loaded.");
      const base = crawl;
      let safeUrl = base.rootUrl;
      try {
        new URL(safeUrl);
      } catch {
        safeUrl = "https://unreachable.invalid/";
      }
      crawl = researchCrawl({
        url: safeUrl,
        label: reqBody.businessName?.trim() || host,
        mode: "unreachable",
        reason,
        text,
        source,
        notes: research?.recommendations,
        base,
      });
      narrate(
        "research",
        "done",
        research
          ? isDe ? "Grok-Recherche abgeschlossen — ich erstelle daraus den Bericht." : "Grok research complete — building the report from it."
          : isDe ? "Recherche abgeschlossen (ohne Grok-Key aus öffentlichen Daten) — ich erstelle daraus den Bericht." : "Research complete (from public data, no Grok key) — building the report from it."
      );
    }
  }
  if (resolution.kind === "url") resolution.resolvedUrl = crawl.rootUrl;
  if (inputIsUrl) resolution.resolvedVia = "input";
  const crawlMs = Date.now() - crawlT0;
  recordSpan(trace, "crawl-site", crawlStartIso, new Date().toISOString(), { url: crawlTarget }, {
    provider: crawl.provider,
    pagesCrawled: crawl.pages.length,
  });
  if (!crawl.researchMode) {
    pushStep(
      "crawl",
      "done",
      isDe
        ? crawl.pages.length + " Seite(n) geprüft via " + crawl.provider + " (" + crawl.pages.map((p) => p.role).join(", ") + ")"
        : "Checked " + crawl.pages.length + " page(s) via " + crawl.provider + " (" + crawl.pages.map((p) => p.role).join(", ") + ")",
      crawlMs
    );
    narrate(
      "crawl",
      "done",
      isDe
        ? crawl.pages.length + " Seiten gecrawlt (Provider: " + crawl.provider + "). Prüfe Impressum, DSGVO, SEO & Mobil…"
        : "Crawled " + crawl.pages.length + " page(s) (Provider: " + crawl.provider + "). Checking Impressum, GDPR, SEO & mobile…"
    );
  }
  if (crawl.httpsBroken && !crawl.unreachable) {
    narrate("crawl", "warn", isDe ? "HTTPS/SSL-Problem erkannt — Inhalte über Ausweichvariante geladen." : "HTTPS/SSL problem detected — content loaded via fallback variant.");
  }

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
    manualMaps: reqBody.manualMaps || (resolvedMaps && !reqBody.manualMaps ? resolvedMaps : undefined),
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
  if (audit.siteProfile) {
    const sp = audit.siteProfile;
    const riskLabel = isDe
      ? sp.riskLevel === "high" ? "hoch" : sp.riskLevel === "medium" ? "mittel" : "niedrig"
      : sp.riskLevel;
    const mapsBreakdown = audit.scoreBreakdown?.find((b) => b.key === "maps");
    const mapsHint = mapsBreakdown && mapsBreakdown.weightPercent === 0
      ? isDe ? " (Google Maps 0 %)" : " (Google Maps 0%)"
      : "";
    pushStep(
      "classify",
      "done",
      isDe
        ? `Website-Typ erkannt: ${sp.siteTypeLabel} (Risiko: ${riskLabel})${mapsHint}`
        : `Site type detected: ${sp.siteTypeLabel} (Risk: ${riskLabel})${mapsHint}`,
      Math.max(5, Date.now() - auditT0),
      sp.agentDecision
    );
    narrate(
      "classify",
      "done",
      isDe
        ? `Website-Typ erkannt: ${sp.siteTypeLabel} (Risiko: ${riskLabel}) — passe Bewertungskriterien an${mapsHint}.`
        : `Site type detected: ${sp.siteTypeLabel} (Risk: ${riskLabel}) — adapting scoring criteria${mapsHint}.`
    );
  }
  narrate(
    "cve",
    "running",
    isDe
      ? "Prüfe erkannte Bibliotheken passiv gegen OSV.dev auf bekannte CVEs…"
      : "Passively checking detected libraries against OSV.dev for known CVEs…"
  );
  const cveT0 = Date.now();
  audit.securityAdvisories = await runPassiveCveCheck(crawl.pages[0], lang);
  const cveMs = Date.now() - cveT0;
  pushStep(
    "cve",
    audit.securityAdvisories.length ? "warn" : "done",
    audit.securityAdvisories.length
      ? isDe
        ? `OSV.dev CVE-Check: ${audit.securityAdvisories.length} Sicherheits-/Update-Hinweis(e)`
        : `OSV.dev CVE Check: ${audit.securityAdvisories.length} security/update advisory(ies)`
      : isDe
        ? "OSV.dev CVE-Check: 0 bekannte CVEs gefunden"
        : "OSV.dev CVE Check: 0 known CVEs found",
    cveMs,
    audit.securityAdvisories.map((a) => `${a.component} ${a.version || ""}: ${a.cveIds.join(", ")}`).join(" | ") || undefined
  );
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
  const fixes = await generateFixes(crawl, maps, audit, lang, { skipLlm: fastBatch });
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
    { city: reqBody.city?.trim() || undefined, businessName: reqBody.businessName?.trim() || undefined, focus, demoMode: demoMode || fastBatch }
  );
  if (crawl.researchMode === "no-website") {
    const label = crawl.inputLabel || originalInput;
    const phrase = isDe ? "(keine Website gefunden)" : "(no website found)";
    const swap = (v: string) =>
      v
        .split("https://no-website.invalid/")
        .join(label + " " + phrase)
        .split("no-website.invalid")
        .join(label);
    fixes.executiveSummary = swap(fixes.executiveSummary);
    fixes.markdownReport = swap(fixes.markdownReport);
    fixes.headSeoSnippet = swap(fixes.headSeoSnippet);
    fixes.localBusinessJsonLd = swap(fixes.localBusinessJsonLd);
    reports.ownerHtml = swap(reports.ownerHtml);
    reports.ownerMarkdown = swap(reports.ownerMarkdown);
    reports.technicianHtml = swap(reports.technicianHtml);
    reports.technicianMarkdown = swap(reports.technicianMarkdown);
    if (result.agentSummary) result.agentSummary = swap(result.agentSummary);
  }
  result.websiteSummary = fixes.websiteSummary;
  result.inputResolution = resolution;
  if (result.websiteSummary && result.agentSummary) {
    result.agentSummary =
      (isDe ? "Website-Zusammenfassung: " : "Website summary: ") + result.websiteSummary + "\n\n" + result.agentSummary;
  }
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
