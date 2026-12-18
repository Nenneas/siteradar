import crypto from "crypto";
import * as cheerio from "cheerio";
import { logger } from "./logger";
import { researchLeadsWithGrok } from "./grokResearch";
import { expandLocation, lookupBusinessInOsm } from "./inputResolver";
import {
  AppLang,
  DiscoveredLead,
  FullAuditResponse,
  LeadDiscoveryRequest,
  LeadDiscoveryResponse,
  LeadIssueFilter,
  LeadSearchPreferences,
  LeadSource,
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
  source: LeadSource;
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

interface NominatimHit {
  lat: string;
  lon: string;
  display_name?: string;
}

interface OverpassElement {
  id: number;
  tags?: Record<string, string>;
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

// Used ONLY when the user actually searches Wien/Vienna and all live providers fail
const VIENNA_DEMO_POOL: Record<string, Omit<RawLeadCandidate, "source">[]> = {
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
  ],
};

function isDirectoryUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return DIRECTORY_BLOCKLIST.some((d) => lower.includes(d));
}

function isViennaLocation(location: string): boolean {
  return /\b(wien|vienna|1[0-2]\d{2})\b/i.test(location);
}

function cleanWebsiteUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const u = new URL(withProto);
    if (!["http:", "https:"].includes(u.protocol)) return null;
    if (isDirectoryUrl(u.toString())) return null;
    return u.toString();
  } catch {
    return null;
  }
}

// =========================================================================
// TIER 1: Apify Google Maps
// =========================================================================
async function discoverViaApify(
  location: string,
  branch: string,
  limit: number,
  token: string,
  customKeywords?: string,
  radiusKm?: number
): Promise<RawLeadCandidate[]> {
  const query = [branch, customKeywords?.trim(), location, radiusKm ? `${radiusKm}km` : ""].filter(Boolean).join(" ").trim();
  logger.info("leads", `[Tier 1] Querying Apify Google Maps for "${query}" (limit ${limit})`);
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
      const url = p.website ? cleanWebsiteUrl(p.website) : null;
      if (!url) continue;
      const host = new URL(url).hostname.replace(/^www\./, "").toLowerCase();
      if (seenHosts.has(host)) continue;
      seenHosts.add(host);
      out.push({
        name: p.title || host,
        branch: p.categoryName || branch,
        address: p.address || null,
        phone: p.phone || p.phoneUnformatted || null,
        website: url,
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

// =========================================================================
// TIER 2: Olostep Live Web Discovery
// =========================================================================
async function discoverViaOlostep(
  location: string,
  branch: string,
  limit: number,
  apiKey: string,
  customKeywords?: string
): Promise<RawLeadCandidate[]> {
  const query = [branch, customKeywords?.trim(), location].filter(Boolean).join(" ").trim();
  const searchUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  logger.info("leads", `[Tier 2] Querying Olostep live discovery for "${query}"`);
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
      const cleanUrl = cleanWebsiteUrl(targetUrl);
      if (!cleanUrl) return;
      const u = new URL(cleanUrl);
      const host = u.hostname.replace(/^www\./, "").toLowerCase();
      if (seenHosts.has(host)) return;
      seenHosts.add(host);

      const phoneMatch = snippet.match(/(?:\+43|\+49|0)[\s./-]?\d{1,4}[\s./-]?\d{3,6}(?:[\s./-]?\d{2,4})?/);
      const addrMatch = snippet.match(/\d{4,5}\s+[A-ZÄÖÜ][a-zäöüß-]+/);

      candidates.push({
        name: title.split(/[|–—-]/)[0]?.trim() || host,
        branch,
        address: addrMatch ? addrMatch[0] : location,
        phone: phoneMatch ? phoneMatch[0].trim() : null,
        website: u.origin,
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

// =========================================================================
// TIER 3: Free Live OpenStreetMap Discovery (Nominatim + Overpass API)
// =========================================================================
async function geocodeLocation(location: string): Promise<{ lat: number; lon: number; label: string } | null> {
  const trimmed = location.trim();
  const postalMatch = trimmed.match(/\b(\d{4,5})\b/);
  const nameOnly = trimmed.replace(/\b\d{4,5}\b/g, "").replace(/[,]+/g, " ").replace(/\s+/g, " ").trim();

  const queries: string[] = [trimmed];
  if (postalMatch && nameOnly) {
    queries.push(`${postalMatch[1]} ${nameOnly}, Austria`);
    queries.push(`${nameOnly}, Austria`);
  } else if (nameOnly && nameOnly !== trimmed) {
    queries.push(`${nameOnly}, Austria`);
  }

  for (const q of queries) {
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=at,de,ch,cz,li&q=${encodeURIComponent(q)}`;
      const res = await fetch(url, {
        headers: {
          "User-Agent": "SiteRadar-Hackathon/1.0 (https://github.com/sme-audit-agent)",
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) continue;
      const hits = (await res.json()) as NominatimHit[];
      if (Array.isArray(hits) && hits.length > 0) {
        const lat = Number(hits[0].lat);
        const lon = Number(hits[0].lon);
        if (!Number.isNaN(lat) && !Number.isNaN(lon)) {
          logger.info("leads", `Nominatim geocoded "${q}" -> (${lat.toFixed(4)}, ${lon.toFixed(4)}) [${hits[0].display_name?.slice(0, 60)}]`);
          return { lat, lon, label: hits[0].display_name || q };
        }
      }
    } catch (err) {
      logger.warn("leads", `Nominatim failed for "${q}": ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return null;
}

function buildOverpassFilters(branch: string, radius: number, lat: number, lon: number): { query: string; generic: boolean } {
  const b = branch.toLowerCase();
  const around = `(around:${radius},${lat},${lon})`;
  const lines: string[] = [];
  let generic = false;

  if (/restaur|gasth|wirt|gastro|heurig|pizza|essen|food|lokal/.test(b)) {
    lines.push(`nwr${around}["amenity"~"^(restaurant|pub|biergarten|fast_food)$"]["website"];`);
    lines.push(`nwr${around}["amenity"~"^(restaurant|pub|biergarten|fast_food)$"]["contact:website"];`);
  } else if (/cafe|café|kaffee|bäck|baeck|baker|konditor/.test(b)) {
    lines.push(`nwr${around}["amenity"~"^(cafe|ice_cream)$"]["website"];`);
    lines.push(`nwr${around}["amenity"~"^(cafe|ice_cream)$"]["contact:website"];`);
    lines.push(`nwr${around}["shop"~"^(bakery|pastry|coffee)$"]["website"];`);
    lines.push(`nwr${around}["shop"~"^(bakery|pastry|coffee)$"]["contact:website"];`);
  } else if (/install|plumb|heiz|sanit|elektri|handwerk|tischler|maler|dach/.test(b)) {
    lines.push(`nwr${around}["craft"~"^(plumber|hvac|electrician|carpenter|painter|roofer|metal_construction)$"]["website"];`);
    lines.push(`nwr${around}["craft"~"^(plumber|hvac|electrician|carpenter|painter|roofer|metal_construction)$"]["contact:website"];`);
  } else if (/fris|hair|salon|kosmet|beauty|barber/.test(b)) {
    lines.push(`nwr${around}["shop"~"^(hairdresser|beauty)$"]["website"];`);
    lines.push(`nwr${around}["shop"~"^(hairdresser|beauty)$"]["contact:website"];`);
  } else if (/zahn|dent|arzt|doctor|klinik|clinic|apothek|pharm/.test(b)) {
    lines.push(`nwr${around}["amenity"~"^(dentist|doctors|clinic|pharmacy)$"]["website"];`);
    lines.push(`nwr${around}["amenity"~"^(dentist|doctors|clinic|pharmacy)$"]["contact:website"];`);
  } else if (/auto|werkstatt|kfz|car|reifen|repair|garage/.test(b)) {
    lines.push(`nwr${around}["shop"~"^(car_repair|car|tyres)$"]["website"];`);
    lines.push(`nwr${around}["shop"~"^(car_repair|car|tyres)$"]["contact:website"];`);
  } else {
    generic = true;
    lines.push(`nwr${around}["name"]["website"]["amenity"];`);
    lines.push(`nwr${around}["name"]["website"]["shop"];`);
    lines.push(`nwr${around}["name"]["website"]["craft"];`);
    lines.push(`nwr${around}["name"]["contact:website"]["shop"];`);
    lines.push(`nwr${around}["name"]["contact:website"]["craft"];`);
  }

  return {
    query: `[out:json][timeout:14];(${lines.join("")});out tags 40;`,
    generic,
  };
}

async function queryOverpass(overpassQuery: string): Promise<OverpassElement[]> {
  const endpoints = [
    "https://overpass.openstreetmap.fr/api/interpreter",
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
  ];
  for (const endpoint of endpoints) {
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": "LokalCheck-Hackathon/1.0",
        },
        body: `data=${encodeURIComponent(overpassQuery)}`,
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) {
        logger.warn("leads", `Overpass (${endpoint}) returned HTTP ${res.status}`);
        continue;
      }
      const raw = (await res.text()).trim();
      if (!raw.startsWith("{")) {
        logger.warn("leads", `Overpass (${endpoint}) returned non-JSON response`);
        continue;
      }
      const data = JSON.parse(raw) as { elements?: OverpassElement[] };
      if (Array.isArray(data.elements)) {
        return data.elements;
      }
    } catch (err) {
      logger.warn("leads", `Overpass (${endpoint}) failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return [];
}

function formatOsmAddress(tags: Record<string, string>, fallbackLocation: string): string {
  const street = [tags["addr:street"], tags["addr:housenumber"]].filter(Boolean).join(" ").trim();
  const city = [tags["addr:postcode"], tags["addr:city"] || tags["addr:place"]].filter(Boolean).join(" ").trim();
  const combined = [street, city].filter(Boolean).join(", ");
  return combined || fallbackLocation;
}

async function discoverViaOpenStreetMap(
  location: string,
  branch: string,
  limit: number,
  onProgress?: (msg: string) => void,
  lang: AppLang = "de",
  radiusKm?: number,
  customKeywords?: string
): Promise<{ candidates: RawLeadCandidate[]; geocodedLabel?: string }> {
  logger.info("leads", `[Tier 3] OpenStreetMap discovery for "${branch}" near "${location}" (radius=${radiusKm || 25}km)`);
  const geo = await geocodeLocation(location);
  if (!geo) {
    logger.warn("leads", `Could not geocode location "${location}" via Nominatim`);
    return { candidates: [] };
  }

  const targetMeters = Math.max(5000, Math.min(50000, (radiusKm || 25) * 1000));
  const radii = targetMeters <= 10000 ? [targetMeters] : [Math.min(10000, targetMeters), targetMeters];
  const seenHosts = new Set<string>();
  const collected: (RawLeadCandidate & { matchScore: number })[] = [];
  const branchTokens = `${branch} ${customKeywords || ""}`
    .toLowerCase()
    .split(/[^a-zäöüß0-9]+/)
    .filter((t) => t.length >= 3);

  for (const radius of radii) {
    if (collected.length >= limit) break;
    const km = Math.round(radius / 1000);
    onProgress?.(
      lang === "de"
        ? `Suche echte Betriebe im Umkreis von ${km} km um ${location} (OpenStreetMap)...`
        : `Searching real local businesses within ${km} km of ${location} (OpenStreetMap)...`
    );

    const { query, generic } = buildOverpassFilters(branch, radius, geo.lat, geo.lon);
    const elements = await queryOverpass(query);
    logger.info("leads", `Overpass (${km} km) returned ${elements.length} raw element(s)`);

    for (const el of elements) {
      const tags = el.tags || {};
      const name = tags.name?.trim();
      const rawWeb = tags.website || tags["contact:website"];
      if (!name || !rawWeb) continue;

      const cleanUrl = cleanWebsiteUrl(rawWeb);
      if (!cleanUrl) continue;
      const host = new URL(cleanUrl).hostname.replace(/^www\./, "").toLowerCase();
      if (seenHosts.has(host)) continue;
      seenHosts.add(host);

      const tagText = `${name} ${tags.amenity || ""} ${tags.shop || ""} ${tags.craft || ""} ${tags.cuisine || ""}`.toLowerCase();
      let matchScore = generic ? 0 : 10;
      for (const tok of branchTokens) {
        if (tagText.includes(tok)) matchScore += 5;
      }

      collected.push({
        name,
        branch: tags.cuisine ? `${branch} (${tags.cuisine})` : branch,
        address: formatOsmAddress(tags, location),
        phone: tags.phone || tags["contact:phone"] || null,
        website: cleanUrl,
        rating: null,
        reviewCount: null,
        hours: tags.opening_hours,
        source: "openstreetmap",
        matchScore,
      });
    }
  }

  collected.sort((a, b) => b.matchScore - a.matchScore);
  const finalCandidates: RawLeadCandidate[] = collected.slice(0, limit).map(({ matchScore: _m, ...rest }) => rest);
  logger.info("leads", `OpenStreetMap selected ${finalCandidates.length} real local business(es) near ${location}`);
  return { candidates: finalCandidates, geocodedLabel: geo.label };
}

function getViennaDemoPool(branch: string, limit: number): RawLeadCandidate[] {
  const b = branch.toLowerCase();
  const list = /cafe|café|kaffee/.test(b) ? VIENNA_DEMO_POOL.cafes : VIENNA_DEMO_POOL.restaurants;
  return list.slice(0, limit).map((item) => ({
    ...item,
    branch: branch || item.branch,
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

ich habe mir heute kurz Ihre Website (${website || businessName}) angesehen und einen automatischen SiteRadar durchgeführt — aktueller Stand: ${score}/100 Punkte.

Dabei sind mir ein paar Punkte aufgefallen, die aktuell lokale Kunden kosten oder leicht vermeidbar sind:
${bulletsDe}

Ich habe Ihnen dazu bereits einen kurzen, leicht verständlichen 1-Seiten-Bericht (inkl. fertiger Lösungen für Ihren Web-Betreuer) vorbereitet. Soll ich ihn Ihnen unverbindlich zusenden?

Beste Grüße`,
    callScript: `"Grüß Gott! Ich rufe kurz wegen der Website von ${businessName} an. Ich habe heute einen kostenlosen SiteRadar gemacht — dabei ist mir aufgefallen: ${topIssues[0]?.title || "ein paar Punkte bei Google-Sichtbarkeit & mobiler Erreichbarkeit"}. Ich habe schon eine kurze Übersicht mit fertigen Lösungen vorbereitet. Darf ich Ihnen die einfach unverbindlich per E-Mail schicken?"`,
  };

  const en: OutreachScript = {
    subject: `Quick website health check for ${businessName} (${score}/100)`,
    email: `Hello ${businessName} team,

I ran a quick SiteRadar audit on your website (${website || businessName}) today — it currently scores ${score}/100 for local Google visibility, Google Maps match, and DACH compliance.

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
  auditRunner: (args: {
    url: string;
    businessName?: string;
    city?: string;
    manualMaps?: ManualMapsInput;
    lang?: AppLang;
    fastBatch?: boolean;
  }) => Promise<FullAuditResponse>,
  onProgress?: (msg: string) => void
): Promise<LeadDiscoveryResponse> {
  const start = Date.now();
  const runId = crypto.randomUUID();
  const lang: AppLang = req.lang === "en" ? "en" : "de";
  const location = req.location.trim() || "1020 Wien";
  const branch = req.branch.trim() || "Restaurants";
  const limit = Math.max(1, Math.min(6, Number(req.limit) || 5));
  const prefs: LeadSearchPreferences = req.preferences || {};
  const radiusKm = prefs.radiusKm ? Math.max(5, Math.min(50, Number(prefs.radiusKm))) : 25;
  const customKeywords = prefs.customKeywords?.trim() || undefined;
  logger.info("leads", `Discovery request: location="${location}", branch="${branch}", limit=${limit}, radius=${radiusKm}km, prefs=${JSON.stringify(prefs)}`);

  const apifyToken = process.env.APIFY_TOKEN?.trim();
  const olostepKey = process.env.OLOSTEP_API_KEY?.trim();

  let candidates: RawLeadCandidate[] = [];
  let source: LeadSource = "none";
  let sourceNote = "";

  // Tier 1: Apify Google Maps
  if (apifyToken) {
    onProgress?.(
      lang === "de"
        ? `Suche auf Google Maps (Apify) nach "${branch}" in "${location}"...`
        : `Searching Google Maps (Apify) for "${branch}" in "${location}"...`
    );
    candidates = await discoverViaApify(location, branch, limit, apifyToken, customKeywords, radiusKm);
    if (candidates.length > 0) {
      source = "apify";
      sourceNote =
        lang === "de"
          ? `Live-Betriebe über Apify Google Maps gefunden ("${branch}" in "${location}").`
          : `Live local businesses found via Apify Google Maps ("${branch}" in "${location}").`
    }
  }

  // Tier 2: Olostep Live Discovery
  if (candidates.length === 0 && olostepKey) {
    onProgress?.(
      lang === "de"
        ? `Suche lokale Websites über Olostep für "${branch}" in "${location}"...`
        : `Searching local websites via Olostep for "${branch}" in "${location}"...`
    );
    candidates = await discoverViaOlostep(location, branch, limit, olostepKey, customKeywords);
    if (candidates.length > 0) {
      source = "olostep";
      sourceNote =
        lang === "de"
          ? `Live-Betriebe über Olostep Websuche gefunden ("${branch}" in "${location}").`
          : `Live local businesses discovered via Olostep web search ("${branch}" in "${location}").`
    }
  }

  // Tier 3: Free Live OpenStreetMap (Nominatim + Overpass) — works for ANY town in DACH without API keys!
  if (candidates.length === 0) {
    const osm = await discoverViaOpenStreetMap(location, branch, limit, onProgress, lang, radiusKm, customKeywords);
    if (osm.candidates.length > 0) {
      candidates = osm.candidates;
      source = "openstreetmap";
      sourceNote =
        lang === "de"
          ? `Echte lokale Betriebe rund um "${location}" live über OpenStreetMap gefunden & geprüft.`
          : `Real local businesses near "${location}" discovered live via OpenStreetMap & audited.`;
    }
  }

  // Tier 4: Vienna Demo Pool ONLY if user actually searched Wien/Vienna!
  if (candidates.length === 0 && isViennaLocation(location)) {
    onProgress?.(
      lang === "de"
        ? `Live-Suche leer — lade kuratierte Wiener Demo-Betriebe für "${branch}"...`
        : `Live search returned empty — loading curated Vienna demo pool for "${branch}"...`
    );
    candidates = getViennaDemoPool(branch, limit);
    source = "demo-pool";
    sourceNote =
      lang === "de"
        ? "Wiener Demo-Pool aktiv (alle Live-Provider lieferten keine Treffer) — Websites werden dennoch live geprüft."
        : "Vienna Demo Pool active (live providers returned no matches) — every website is still audited live.";
  }

  // Tier 5: Grok research fallback when Apify + Olostep + OSM found nothing (unusual queries / typos)
  if (candidates.length === 0 && process.env.XAI_API_KEY?.trim()) {
    onProgress?.(
      lang === "de"
        ? "Keine Treffer über Apify, Olostep & OpenStreetMap — Grok recherchiert Betriebe für „" + branch + "“ in „" + location + "“…"
        : 'No matches via Apify, Olostep & OpenStreetMap — Grok is researching businesses for "' + branch + '" in "' + location + '"…'
    );
    const suggestions = await researchLeadsWithGrok(branch, location, limit);
    for (const g of suggestions) {
      let website = g.website || "";
      if (!website) {
        const osm = await lookupBusinessInOsm(g.name, g.address || location);
        if (osm?.website) website = osm.website;
      }
      candidates.push({
        name: g.name,
        branch: g.branch || branch,
        address: g.address || null,
        phone: g.phone || null,
        website: website || g.name,
        rating: null,
        reviewCount: null,
        source: "grok-research",
      });
    }
    if (candidates.length > 0) {
      source = "grok-research";
      sourceNote =
        lang === "de"
          ? "Grok-Recherche: Live-Provider fanden keine Treffer für „" + branch + "“ in „" + location + "“ — Betriebe aus Grok-Recherche (bitte Angaben prüfen)."
          : 'Grok research: live providers found no matches for "' + branch + '" in "' + location + '" — businesses from Grok research (please verify details).';
      logger.info("leads", "Grok research fallback returned " + candidates.length + " candidate(s)");
    }
  }

  // Tier 6: typo-tolerant retry — corrected location spelling via OpenStreetMap, then direct OSM business lookup
  if (candidates.length === 0) {
    const variants = expandLocation(location).filter((v) => v.toLowerCase() !== location.toLowerCase());
    for (const v of variants) {
      const osm = await discoverViaOpenStreetMap(v, branch, limit, onProgress, lang, radiusKm, customKeywords);
      if (osm.candidates.length > 0) {
        candidates = osm.candidates;
        source = "openstreetmap";
        sourceNote =
          lang === "de"
            ? "OpenStreetMap-Treffer für korrigierten Ort „" + v + "“ (Eingabe: „" + location + "“)."
            : 'OpenStreetMap matches for corrected location "' + v + '" (input: "' + location + '").';
        break;
      }
    }
  }

  // Honest empty result for non-Vienna locations — NEVER silently return Vienna!
  if (candidates.length === 0) {
    const durationMs = Date.now() - start;
    source = "none";
    sourceNote =
      lang === "de"
        ? `Keine Betriebe mit hinterlegter Website für "${branch}" im Umkreis von 25 km um "${location}" gefunden. Versuche einen breiteren Branchenbegriff (z. B. "Restaurants" oder "Cafés") oder hinterlege APIFY_TOKEN / OLOSTEP_API_KEY in .env.`
        : `No businesses with a listed website were found for "${branch}" within 25 km of "${location}". Try a broader branch name or add APIFY_TOKEN / OLOSTEP_API_KEY in .env.`;
    logger.warn("leads", `No leads found for "${branch}" near "${location}" (${durationMs} ms)`);
    return {
      runId,
      discoveredAt: new Date().toISOString(),
      lang,
      location,
      branch,
      source,
      sourceNote,
      leads: [],
      allLeads: [],
      totalAudited: 0,
      appliedPreferences: prefs,
      durationMs,
    };
  }

  onProgress?.(
    lang === "de"
      ? `Prüfe ${candidates.length} gefundene Websites parallel live...`
      : `Auditing ${candidates.length} discovered local websites live in parallel...`
  );

  const auditedLeads = await Promise.all(
    candidates.map(async (c): Promise<DiscoveredLead> => {
      const id = crypto.randomUUID();
      try {
        const auditPromise = auditRunner({
          url: c.website,
          businessName: c.name,
          city: location,
          lang,
          fastBatch: true,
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
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Audit timed out (25s)")), 25000)),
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
            title: lang === "de" ? "Website konnte nicht geladen werden" : "Website failed to load or timed out",
            explanation:
              lang === "de"
                ? `${c.website} war nicht erreichbar (${msg}). Kunden über Google sehen möglicherweise eine Fehlermeldung.`
                : `Could not reach ${c.website} (${msg}). Customers clicking from Google may see an error.`,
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

  auditedLeads.sort((a, b) => a.overallScore - b.overallScore);

  const matchesIssueFilter = (lead: DiscoveredLead, filter: LeadIssueFilter): boolean => {
    const ids = (lead.fullAudit?.audit.issues || []).map((i) => i.id.toLowerCase());
    if (filter === "impressum") return ids.some((id) => id.includes("impressum"));
    if (filter === "privacy") return ids.some((id) => id.includes("privacy"));
    if (filter === "tel") return ids.some((id) => id.includes("tel-cta"));
    if (filter === "mobile") return ids.some((id) => id.includes("tel-cta") || id.includes("viewport") || id.includes("large-html"));
    if (filter === "maps") return ids.some((id) => id.startsWith("maps-"));
    return true;
  };

  const filteredLeads = auditedLeads.filter((lead) => {
    if (typeof prefs.maxScore === "number" && prefs.maxScore < 100 && lead.overallScore > prefs.maxScore) {
      return false;
    }
    if (typeof prefs.minRating === "number" && prefs.minRating > 0) {
      if (lead.rating !== null && lead.rating < prefs.minRating) return false;
      if (lead.rating === null && source === "apify") return false;
    }
    if (prefs.onlyWithPhone && !lead.phone) {
      return false;
    }
    if (prefs.onlyWithWebsite !== false && !lead.website) {
      return false;
    }
    if (Array.isArray(prefs.mustHaveIssues) && prefs.mustHaveIssues.length > 0) {
      const hasAny = prefs.mustHaveIssues.some((f) => matchesIssueFilter(lead, f));
      if (!hasAny) return false;
    }
    return true;
  });

  const durationMs = Date.now() - start;
  logger.info(
    "leads",
    `Lead discovery complete: ${filteredLeads.length}/${auditedLeads.length} matched preferences via ${source} for "${location}" in ${durationMs} ms`
  );

  return {
    runId,
    discoveredAt: new Date().toISOString(),
    lang,
    location,
    branch,
    source,
    sourceNote,
    leads: filteredLeads,
    allLeads: auditedLeads,
    totalAudited: auditedLeads.length,
    appliedPreferences: prefs,
    durationMs,
  };
}
