import { AppLang, MapsListing } from "./types";

/**
 * Smart input handling: decide whether the audit input is a website URL/domain
 * or a business name / free-text query, and clean URLs so "Invalid URL" never happens.
 */

export function cleanInput(raw: string): string {
  return String(raw || "")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .trim()
    .replace(/^[<"'“”‘’]+|[>"'“”‘’]+$/g, "")
    .replace(/[.,;:!?]+$/, "")
    .trim();
}

const DOMAIN_RE =
  /^(?:[a-z0-9\u00a1-\uffff](?:[a-z0-9\u00a1-\uffff-]{0,61}[a-z0-9\u00a1-\uffff])?\.)+(?:[a-z\u00a1-\uffff]{2,24}|xn--[a-z0-9-]{2,59})$/i;

/** True if the input looks like a URL or bare domain (mfjs.at, www.x.at, https://x.cz/de/). */
export function looksLikeWebsite(raw: string): boolean {
  let s = cleanInput(raw);
  if (!s) return false;
  const hasScheme = /^https?:\/\//i.test(s);
  if (hasScheme) s = s.replace(/^https?:\/\//i, "");
  // Accidental spaces inside a URL ("https:// mfjs.at", "mfjs . at")
  if (/\s/.test(s)) {
    const compact = s.replace(/\s*\.\s*/g, ".").replace(/\s*\/\s*/g, "/");
    if (/\s/.test(compact) || !hasScheme) return false;
    s = compact;
  }
  if (/^(mailto|tel|javascript|ftp):/i.test(s)) return false;
  const hostPort = s.split(/[/?#]/)[0];
  const host = hostPort.replace(/:\d+$/, "").replace(/^www\./i, (m) => m); // keep www for domain test
  if (/^localhost(:\d+)?$/i.test(hostPort)) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return true;
  try {
    return DOMAIN_RE.test(decodeURIComponent(host)) || DOMAIN_RE.test(host);
  } catch {
    return DOMAIN_RE.test(host);
  }
}

/** Normalize a URL/domain input. Never throws for website-like input; throws only if unparsable. */
export function normalizeUrl(raw: string): string {
  let trimmed = cleanInput(raw);
  if (!trimmed) throw new Error("URL is required");
  if (/^https?:\/\//i.test(trimmed)) {
    trimmed = trimmed.replace(/^(https?:\/\/)\s*/i, "$1").replace(/\s*\.\s*/g, ".").replace(/\s*\/\s*/g, "/").replace(/\s+/g, "");
  } else {
    trimmed = trimmed.replace(/\s+/g, "");
  }
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : "https://" + trimmed;
  const parsed = new URL(withProto);
  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("Only http and https URLs are supported");
  }
  if (!parsed.hostname) throw new Error("Invalid URL");
  return parsed.toString();
}

/** Correct common typos so OSM/Maps lookups work (e.g. "Teschechien/ Vissibrod" -> "Vyšší Brod"). */
export function expandLocation(city?: string): string[] {
  const base = (city || "").trim();
  if (!base) return [];
  const out: string[] = [];
  const add = (v: string) => {
    const c = v.replace(/\s+/g, " ").trim();
    if (c && !out.some((x) => x.toLowerCase() === c.toLowerCase())) out.push(c);
  };
  let c = base.replace(/[\/,;|]+/g, " ").replace(/\s+/g, " ").trim();
  c = c
    .replace(/\b(teschechien|tschechien|tschechische republik|czech republic|czechia|česko|cesko)\b/gi, " ")
    .replace(/\b(österreich|oesterreich|austria)\b/gi, " Österreich ")
    .replace(/\s+/g, " ")
    .trim();
  c = c.replace(/\b(vissibrod|vyssi ?brod|vissy ?brod|vyšší ?brod|hohenfurth)\b/gi, "Vyšší Brod");
  add(c);
  add(base);
  return out;
}

/** Fix obvious typos in business names for lookups ("Cafee" -> "Cafe"). */
export function cleanBusinessQuery(name: string): string {
  return name
    .replace(/\bcafee\b/gi, "cafe")
    .replace(/\brestauraunt\b/gi, "restaurant")
    .replace(/\brestarant\b/gi, "restaurant")
    .replace(/&/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const OSM_UA = "SiteRadar-Hackathon/1.0 (https://github.com/Nenneas/siteradar)";

export interface OsmPlace {
  name?: string;
  displayName?: string;
  website?: string;
  phone?: string;
  category?: string;
  address?: string;
  lat?: number;
  lon?: number;
}

interface NominatimHit {
  display_name?: string;
  name?: string;
  lat?: string;
  lon?: string;
  type?: string;
  category?: string;
  extratags?: Record<string, string> | null;
  address?: Record<string, string>;
}

async function nominatim(q: string): Promise<NominatimHit[]> {
  try {
    const url =
      "https://nominatim.openstreetmap.org/search?format=json&limit=5&extratags=1&addressdetails=1&q=" +
      encodeURIComponent(q);
    const res = await fetch(url, {
      headers: { "User-Agent": OSM_UA, Accept: "application/json", "Accept-Language": "de,en;q=0.8" },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return [];
    const hits = (await res.json()) as NominatimHit[];
    return Array.isArray(hits) ? hits : [];
  } catch {
    return [];
  }
}

function hitToPlace(h: NominatimHit): OsmPlace {
  const tags = h.extratags || {};
  const a = h.address || {};
  const street = [a.road, a.house_number].filter(Boolean).join(" ");
  const town = [a.postcode, a.town || a.city || a.village || a.municipality].filter(Boolean).join(" ");
  return {
    name: h.name || a.amenity || undefined,
    displayName: h.display_name,
    website: tags.website || tags["contact:website"] || tags.url || undefined,
    phone: tags.phone || tags["contact:phone"] || undefined,
    category: h.type,
    address: [street, town, a.country].filter(Boolean).join(", ") || h.display_name,
    lat: h.lat ? Number(h.lat) : undefined,
    lon: h.lon ? Number(h.lon) : undefined,
  };
}

/** Look up a business in OpenStreetMap (free). Tries several query variants incl. typo fixes. */
export async function lookupBusinessInOsm(name: string, city?: string): Promise<OsmPlace | null> {
  const cleanName = cleanBusinessQuery(name);
  const firstWord = cleanName.split(" ")[0] || cleanName;
  const cities = expandLocation(city);
  const queries: string[] = [];
  for (const c of cities.length ? cities : [""]) {
    queries.push([cleanName, c].filter(Boolean).join(" "));
    if (firstWord.length >= 3 && firstWord !== cleanName) queries.push([firstWord, c].filter(Boolean).join(" "));
  }
  if (!cities.length) queries.push(cleanName);
  const seen = new Set<string>();
  let fallback: OsmPlace | null = null;
  for (const q of queries) {
    const key = q.toLowerCase();
    if (!q || seen.has(key)) continue;
    seen.add(key);
    const hits = await nominatim(q);
    const pois = hits.filter((h) => h.category !== "boundary" && h.category !== "place");
    for (const h of pois.length ? pois : hits) {
      const place = hitToPlace(h);
      if (place.website) return place;
      if (!fallback && pois.includes(h)) fallback = place;
    }
    if (seen.size >= 4) break;
  }
  return fallback;
}

/** Google Maps lookup via Apify for a business name (returns listing incl. website if present). */
export async function lookupBusinessOnMaps(name: string, city?: string): Promise<MapsListing | null> {
  const token = process.env.APIFY_TOKEN?.trim();
  if (!token) return null;
  const cities = expandLocation(city);
  const query = [cleanBusinessQuery(name), cities[0] || ""].filter(Boolean).join(" ");
  try {
    const endpoint =
      "https://api.apify.com/v2/acts/compass~crawler-google-places/run-sync-get-dataset-items?token=" +
      encodeURIComponent(token) +
      "&timeout=25";
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        searchStringsArray: [query],
        maxCrawledPlacesPerSearch: 3,
        language: "de",
        deeperCityScrape: false,
      }),
      signal: AbortSignal.timeout(26000),
    });
    if (!res.ok) return null;
    const items = (await res.json()) as Array<{
      title?: string;
      address?: string;
      phone?: string;
      website?: string;
      totalScore?: number;
      reviewsCount?: number;
      categories?: string[];
      categoryName?: string;
      url?: string;
    }>;
    if (!Array.isArray(items) || !items.length) return null;
    const match = items.find((i) => i.website) || items[0];
    return {
      status: "live",
      provider: "apify-google-maps",
      query,
      name: match.title,
      address: match.address,
      phone: match.phone,
      website: match.website,
      rating: match.totalScore,
      reviewCount: match.reviewsCount,
      categories: match.categories || (match.categoryName ? [match.categoryName] : undefined),
      mapsUrl: match.url,
    };
  } catch {
    return null;
  }
}

export function langOf(lang?: AppLang): AppLang {
  return lang === "en" ? "en" : "de";
}
