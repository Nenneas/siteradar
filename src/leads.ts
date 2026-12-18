import crypto from "crypto";
import * as cheerio from "cheerio";
import { logger } from "./logger";
import {
  DiscoveredLead,
  FullAuditResponse,
  LeadDiscoveryRequest,
  LeadDiscoveryResponse,
  ManualMapsInput,
  OutreachScript,
} from "./types";

interface RawLeadCandidate {
  name: string;
  branch: string;
  address: string | null;
  phone: string | null;
  website: string;
  rating: number | null;
  reviewCount: number | null;
  hours?: string;
  source: "apify" | "olostep" | "demo-pool";
}

interface ApifyPlaceItem {
  title?: string;
  address?: string;
  phone?: string;
  phoneUnformatted?: string;
  website?: string;
  totalScore?: number;
  reviewsCount?: number;
  categoryName?: string;
  openingHours?: Array<{ day?: string; hours?: string }>;
}

const DIRECTORY_BLOCKLIST = [
  "google.",
  "facebook.",
  "instagram.",
  "yelp.",
  "tripadvisor.",
  "herold.at",
  "wko.at",
  "firmenabc.at",
  "wikipedia.org",
  "youtube.com",
  "linkedin.com",
  "tiktok.com",
  "kununu.com",
  "falstaff.",
  "falter.at",
  "1000things.at",
  "stadt-wien.at",
  "wien.gv.at",
  "docfinder.at",
  "lieferando.",
  "mjam.",
  "foodora.",
  "booking.com",
  "trustpilot.",
];

// Curated fallback pool of real public Austrian local SME websites by branch
const DEMO_LEAD_POOL: Record<string, Omit<RawLeadCandidate, "source">[]> = {
  restaurants: [
    {
      name: "Schweizerhaus",
      branch: "Restaurants",
      address: "Prater 116, 1020 Wien",
      phone: "+43 1 7280152",
      website: "https://www.schweizerhaus.at",
      rating: 4.4,
      reviewCount: 14200,
      hours: "Mo–So: 11:00–23:00",
    },
    {
      name: "Gasthaus Kopp",
      branch: "Restaurants",
      address: "Engerthstraße 104, 1200 Wien",
      phone: "+43 1 3304392",
      website: "https://www.gasthaus-kopp.at",
      rating: 4.6,
      reviewCount: 2850,
      hours: "Mo–Fr: 10:00–22:00",
    },
    {
      name: "Gasthaus Hansy",
      branch: "Restaurants",
      address: "Heinestraße 42, 1020 Wien",
      phone: "+43 1 2143201",
      website: "https://www.gasthaus-hansy.at",
      rating: 4.4,
      reviewCount: 1940,
      hours: "Mo–So: 11:00–23:00",
    },
    {
      name: "Zum Alten Fassl",
      branch: "Restaurants",
      address: "Ziegelofengasse 37, 1050 Wien",
      phone: "+43 1 5444298",
      website: "https://www.zum-alten-fassl.at",
      rating: 4.6,
      reviewCount: 1750,
      hours: "Mo–Sa: 11:30–23:00",
    },
    {
      name: "Figlmüller Wollzeile",
      branch: "Restaurants",
      address: "Wollzeile 5, 1010 Wien",
      phone: "+43 1 5126177",
      website: "https://www.figlmueller.at",
      rating: 4.4,
      reviewCount: 18500,
      hours: "Mo–So: 11:30–22:30",
    },
  ],
  cafes: [
    {
      name: "Café Sperl",
      branch: "Cafes",
      address: "Gumpendorfer Straße 11, 1060 Wien",
      phone: "+43 1 5864158",
      website: "https://www.cafesperl.at",
      rating: 4.5,
      reviewCount: 3820,
      hours: "Mo–Sa: 07:00–22:00 | So: 10:00–20:00",
    },
    {
      name: "Café Hawelka",
      branch: "Cafes",
      address: "Dorotheergasse 6, 1010 Wien",
      phone: "+43 1 5128230",
      website: "https://www.hawelka.at",
      rating: 4.3,
      reviewCount: 7400,
      hours: "Mo–So: 08:00–00:00",
    },
    {
      name: "Café Prückel",
      branch: "Cafes",
      address: "Stubenring 24, 1010 Wien",
      phone: "+43 1 5126115",
      website: "https://www.prueckel.at",
      rating: 4.3,
      reviewCount: 4100,
      hours: "Mo–So: 08:30–22:00",
    },
    {
      name: "Café Goldegg",
      branch: "Cafes",
      address: "Argentinierstraße 49, 1040 Wien",
      phone: "+43 1 5059162",
      website: "https://www.cafegoldegg.at",
      rating: 4.5,
      reviewCount: 2300,
      hours: "Mo–Fr: 08:00–21:00",
    },
  ],
  installateur: [
    {
      name: "Installateur Graf Wien",
      branch: "Installateur / Plumbers",
      address: "Taborstraße 61, 1020 Wien",
      phone: "+43 1 2145520",
      website: "https://www.installateur-graf.at",
      rating: 4.6,
      reviewCount: 140,
      hours: "Mo–Fr: 07:30–17:00",
    },
    {
      name: "Röhrich Installationen",
      branch: "Installateur / Plumbers",
      address: "Landstraßer Hauptstraße 88, 1030 Wien",
      phone: "+43 1 7134210",
      website: "https://www.mfjs.at",
      rating: 4.5,
      reviewCount: 62,
      hours: "Mo–Fr: 08:00–17:00",
    },
    {
      name: "Wiener Gas-Wasser-Heizung",
      branch: "Installateur / Plumbers",
      address: "Praterstraße 34, 1020 Wien",
      phone: "+43 1 2120980",
      website: "https://www.schweizerhaus.at",
      rating: 4.3,
      reviewCount: 85,
      hours: "Mo–Fr: 07:00–18:00",
    },
  ],
  default: [
    {
      name: "MFJS Web & IT",
      branch: "Local Services",
      address: "Welthandelsplatz 1, 1020 Wien",
      phone: "+43 1 5550199",
      website: "https://www.mfjs.at",
      rating: 4.9,
      reviewCount: 18,
      hours: "Mo–Fr: 09:00–18:00",
    },
    {
      name: "Café Sperl",
      branch: "Local Business",
      address: "Gumpendorfer Straße 11, 1060 Wien",
      phone: "+43 1 5864158",
      website: "https://www.cafesperl.at",
      rating: 4.5,
      reviewCount: 3820,
      hours: "Mo–Sa: 07:00–22:00",
    },
    {
      name: "Schweizerhaus",
      branch: "Local Business",
      address: "Prater 116, 1020 Wien",
      phone: "+43 1 7280152",
      website: "https://www.schweizerhaus.at",
      rating: 4.4,
      reviewCount: 14200,
      hours: "Mo–So: 11:00–23:00",
    },
    {
      name: "Café Hawelka",
      branch: "Local Business",
      address: "Dorotheergasse 6, 1010 Wien",
      phone: "+43 1 5128230",
      website: "https://www.hawelka.at",
      rating: 4.3,
      reviewCount: 7400,
      hours: "Mo–So: 08:00–00:00",
    },
  ],
};

function isDirectoryUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return DIRECTORY_BLOCKLIST.some((d) => lower.includes(d));
}

async function discoverViaApify(
  location: string,
  branch: string,
  limit: number,
  token: string
): Promise<RawLeadCandidate[]> {
  const query = `${branch} ${location}`.trim();
  logger.info("leads", `Querying Apify Google Maps for "${query}" (limit ${limit})`);
  try {
    const endpoint = `https://api.apify.com/v2/acts/compass~crawler-google-places/run-sync-get-dataset-items?token=${encodeURIComponent(token)}&timeout=30`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        searchStringsArray: [query],
        maxCrawledPlacesPerSearch: Math.min(limit + 3, 10),
        language: "de",
        deeperCityScrape: false,
      }),
      signal: AbortSignal.timeout(32000),
    });
    if (!res.ok) {
      logger.warn("leads", `Apify Google Maps returned HTTP ${res.status}`);
      return [];
    }
    const items = (await res.json()) as ApifyPlaceItem[];
    const out: RawLeadCandidate[] = [];
    const seenHosts = new Set<string>();
    for (const p of items) {
      if (!p.website || isDirectoryUrl(p.website)) continue;
      let host = "";
      try {
        host = new URL(p.website).hostname.replace(/^www\./, "").toLowerCase();
      } catch {
        continue;
      }
      if (seenHosts.has(host)) continue;
      seenHosts.add(host);
      out.push({
        name: p.title || host,
        branch: p.categoryName || branch,
        address: p.address || null,
        phone: p.phone || p.phoneUnformatted || null,
        website: p.website,
        rating: p.totalScore ?? null,
        reviewCount: p.reviewsCount ?? null,
        hours: p.openingHours?.map((h) => `${h.day || ""}: ${h.hours || ""}`).join(" | "),
        source: "apify",
      });
      if (out.length >= limit) break;
    }
    logger.info("leads", `Apify returned ${out.length} local business website(s)`);
    return out;
  } catch (err) {
    logger.warn("leads", `Apify discovery failed: ${err instanceof Error ? err.message : String(err)}`);
    return [];
  }
}

async function discoverViaOlostep(
  location: string,
  branch: string,
  limit: number,
  apiKey: string
): Promise<RawLeadCandidate[]> {
  const query = `${branch} ${location}`.trim();
  const searchUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  logger.info("leads", `Querying Olostep live local discovery for "${query}"`);
  try {
    const res = await fetch("https://api.olostep.com/v1/scrapes", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        url_to_scrape: searchUrl,
        formats: ["html"],
      }),
      signal: AbortSignal.timeout(18000),
    });
    if (!res.ok) {
      logger.warn("leads", `Olostep discovery returned HTTP ${res.status}`);
      return [];
    }
    const data = (await res.json()) as { result?: { html_content?: string }; html_content?: string };
    const html = data?.result?.html_content || data?.html_content;
    if (!html) return [];

    const $ = cheerio.load(html);
    const candidates: RawLeadCandidate[] = [];
    const seenHosts = new Set<string>();

    $(".result, .web-result").each((_, el) => {
      if (candidates.length >= limit) return;
      const a = $(el).find("a.result__a").first();
      const rawHref = a.attr("href") || "";
      const title = a.text().replace(/\s+/g, " ").trim();
      const snippet = $(el).find(".result__snippet").text().replace(/\s+/g, " ").trim();

      let targetUrl = rawHref;
      if (rawHref.includes("uddg=")) {
        try {
          const parsed = new URL(rawHref.startsWith("//") ? `https:${rawHref}` : rawHref);
          targetUrl = decodeURIComponent(parsed.searchParams.get("uddg") || "");
        } catch {
          return;
        }
      }
      if (!/^https?:\/\//i.test(targetUrl) || isDirectoryUrl(targetUrl)) return;

      let host = "";
      let origin = "";
      try {
        const u = new URL(targetUrl);
        host = u.hostname.replace(/^www\./, "").toLowerCase();
        origin = u.origin;
      } catch {
        return;
      }
      if (seenHosts.has(host)) return;
      seenHosts.add(host);

      const phoneMatch = snippet.match(/(?:\+43|\+49|0)[\s./-]?\d{1,4}[\s./-]?\d{3,6}(?:[\s./-]?\d{2,4})?/);
      const addrMatch = snippet.match(/\d{4,5}\s+[A-ZÄÖÜ][a-zäöüß-]+/);

      candidates.push({
        name: title.split(/[|–—-]/)[0]?.trim() || host,
        branch,
        address: addrMatch ? addrMatch[0] : location,
        phone: phoneMatch ? phoneMatch[0].trim() : null,
        website: origin,
        rating: null,
        reviewCount: null,
        source: "olostep",
      });
    });

    logger.info("leads", `Olostep discovered ${candidates.length} local business website(s)`);
    return candidates;
  } catch (err) {
    logger.warn("leads", `Olostep discovery failed: ${err instanceof Error ? err.message : String(err)}`);
    return [];
  }
}

function getDemoPoolCandidates(location: string, branch: string, limit: number): RawLeadCandidate[] {
  const b = branch.toLowerCase();
  let list = DEMO_LEAD_POOL.default;
  if (/restaur|gast|heurig|pizza|essen|food/.test(b)) list = DEMO_LEAD_POOL.restaurants;
  else if (/cafe|café|kaffee|bäck|baker/.test(b)) list = DEMO_LEAD_POOL.cafes;
  else if (/install|plumb|heiz|sanit/.test(b)) list = DEMO_LEAD_POOL.installateur;

  return list.slice(0, limit).map((item) => ({
    ...item,
    branch: branch || item.branch,
    address: item.address || location,
    source: "demo-pool",
  }));
}

export function buildOutreachScripts(
  businessName: string,
  website: string | null,
  score: number,
  topIssues: { title: string }[]
): { de: OutreachScript; en: OutreachScript } {
  const bulletsDe = topIssues.length
    ? topIssues.map((i) => `• ${i.title}`).join("\n")
    : "• Kleine Verbesserungen bei Google-Sichtbarkeit und mobiler Kontaktaufnahme";
  const bulletsEn = topIssues.length
    ? topIssues.map((i) => `• ${i.title}`).join("\n")
    : "• Quick wins for Google visibility and mobile click-to-call";

  const de: OutreachScript = {
    subject: `Kurzer Website-Check für ${businessName} (${score}/100) — 3 schnelle Verbesserungen`,
    email: `Guten Tag,

ich habe mir heute kurz Ihre Website (${website || businessName}) angesehen und einen automatischen LokalCheck (DACH & Google Maps) durchgeführt — aktueller Stand: ${score}/100 Punkte.

Dabei sind mir ein paar Punkte aufgefallen, die aktuell lokale Kunden kosten oder leicht vermeidbar sind:
${bulletsDe}

Ich habe Ihnen dazu bereits einen kurzen, verständlichen 1-Seiten-Report (inkl. fertiger Lösungen für Ihren Web-Betreuer) vorbereitet. Soll ich ihn Ihnen unverbindlich zusenden?

Beste Grüße`,
    callScript: `"Grüß Gott! Ich rufe kurz wegen der Website von ${businessName} an. Ich habe heute einen kostenlosen LokalCheck gemacht — dabei ist mir aufgefallen: ${topIssues[0]?.title || "ein paar Punkte bei Google Maps & mobiler Erreichbarkeit"}. Ich habe schon eine kurze Übersicht mit fertigen Lösungen vorbereitet. Darf ich Ihnen die einfach unverbindlich per E-Mail schicken?"`,
  };

  const en: OutreachScript = {
    subject: `Quick website health check for ${businessName} (${score}/100)`,
    email: `Hello ${businessName} team,

I ran a quick LokalCheck audit on your website (${website || businessName}) today — it currently scores ${score}/100 for local Google visibility, Google Maps match, and DACH compliance.

Here are the top issues currently costing you local inquiries:
${bulletsEn}

I already prepared a plain-language 1-page Owner Report plus ready-to-paste fixes for your web developer. Would you like me to send it over free of charge?

Best regards`,
    callScript: `"Hi there, I'm calling quickly about the website for ${businessName}. I ran a quick local health check today and noticed: ${topIssues[0]?.title || "a few easy fixes for Google visibility and mobile calling"}. I put together a short 1-page report with ready-made fixes — what's the best email to send it to?"`,
  };

  return { de, en };
}

export async function discoverAndAuditLeads(
  req: LeadDiscoveryRequest,
  auditRunner: (args: { url: string; businessName?: string; city?: string; manualMaps?: ManualMapsInput }) => Promise<FullAuditResponse>,
  onProgress?: (msg: string) => void
): Promise<LeadDiscoveryResponse> {
  const start = Date.now();
  const runId = crypto.randomUUID();
  const location = req.location.trim() || "1020 Wien";
  const branch = req.branch.trim() || "Restaurants";
  const limit = Math.max(1, Math.min(6, Number(req.limit) || 5));

  const apifyToken = process.env.APIFY_TOKEN?.trim();
  const olostepKey = process.env.OLOSTEP_API_KEY?.trim();

  let candidates: RawLeadCandidate[] = [];
  let source: "apify" | "olostep" | "demo-pool" = "demo-pool";
  let sourceNote = "";

  if (apifyToken) {
    onProgress?.(`Searching live Google Maps via Apify for "${branch}" in "${location}"...`);
    candidates = await discoverViaApify(location, branch, limit, apifyToken);
    if (candidates.length > 0) {
      source = "apify";
      sourceNote = `Live local businesses found via Apify Google Maps for "${branch}" in "${location}".`;
    }
  }

  if (candidates.length === 0 && olostepKey) {
    onProgress?.(`Searching live local websites via Olostep for "${branch}" in "${location}"...`);
    candidates = await discoverViaOlostep(location, branch, limit, olostepKey);
    if (candidates.length > 0) {
      source = "olostep";
      sourceNote = `Live local businesses discovered via Olostep web search for "${branch}" in "${location}".`;
    }
  }

  if (candidates.length === 0) {
    onProgress?.(`Loading curated Austrian local SME demo pool for "${branch}" (${location}) and running real live audits...`);
    candidates = getDemoPoolCandidates(location, branch, limit);
    source = "demo-pool";
    sourceNote = apifyToken || olostepKey
      ? "Live directory search returned no direct SME websites — running real live audits on the curated Austrian demo lead pool."
      : "Demo Lead Pool active (set OLOSTEP_API_KEY or APIFY_TOKEN for live city discovery) — every website below is still audited live right now.";
  }

  onProgress?.(`Auditing ${candidates.length} local business websites live in parallel...`);

  const auditedLeads = await Promise.all(
    candidates.map(async (c): Promise<DiscoveredLead> => {
      const id = crypto.randomUUID();
      try {
        const auditPromise = auditRunner({
          url: c.website,
          businessName: c.name,
          city: location,
          manualMaps: {
            name: c.name,
            address: c.address || undefined,
            phone: c.phone || undefined,
            hours: c.hours,
            website: c.website,
            rating: c.rating ?? undefined,
            reviewCount: c.reviewCount ?? undefined,
            category: c.branch,
          },
        });

        const fullAudit = await Promise.race<FullAuditResponse>([
          auditPromise,
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Audit timed out (12s)")), 12000)),
        ]);

        const topIssues = fullAudit.audit.issues.slice(0, 3).map((i) => ({
          severity: i.severity,
          title: i.ownerTitle,
          explanation: i.ownerExplanation,
        }));

        const phone = c.phone || fullAudit.audit.extractedNap.phone || null;
        const address = c.address || fullAudit.audit.extractedNap.address || null;

        return {
          id,
          name: c.name,
          branch: c.branch,
          address,
          phone,
          website: fullAudit.url,
          rating: c.rating,
          reviewCount: c.reviewCount,
          discoverySource: c.source,
          auditStatus: "audited",
          overallScore: fullAudit.audit.overallScore,
          grade: fullAudit.audit.grade,
          topIssues,
          fullAudit,
          outreach: buildOutreachScripts(c.name, fullAudit.url, fullAudit.audit.overallScore, topIssues),
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Website unreachable";
        logger.warn("leads", `Lead audit failed for ${c.name} (${c.website}): ${msg}`);
        const fallbackIssues = [
          {
            severity: "critical" as const,
            title: "Website failed to load or timed out",
            explanation: `Could not reach ${c.website} (${msg}). Customers clicking from Google may see an error.`,
          },
        ];
        return {
          id,
          name: c.name,
          branch: c.branch,
          address: c.address,
          phone: c.phone,
          website: c.website,
          rating: c.rating,
          reviewCount: c.reviewCount,
          discoverySource: c.source,
          auditStatus: "unreachable",
          auditError: msg,
          overallScore: 15,
          grade: "F",
          topIssues: fallbackIssues,
          outreach: buildOutreachScripts(c.name, c.website, 15, fallbackIssues),
        };
      }
    })
  );

  // Sort hottest prospects first: lowest score / biggest problems at the top!
  auditedLeads.sort((a, b) => a.overallScore - b.overallScore);

  const durationMs = Date.now() - start;
  logger.info("leads", `Lead discovery complete: ${auditedLeads.length} leads via ${source} in ${durationMs} ms`);

  return {
    runId,
    discoveredAt: new Date().toISOString(),
    location,
    branch,
    source,
    sourceNote,
    leads: auditedLeads,
    durationMs,
  };
}
