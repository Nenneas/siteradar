import * as cheerio from "cheerio";
import { CrawledPage, CrawlProvider, CrawlResult, PageRole } from "./types";

const MAX_PAGES = 5;
const FETCH_TIMEOUT_MS = 9000;
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export { normalizeUrl } from "./inputResolver";
import { normalizeUrl } from "./inputResolver";

export interface FetchFailure {
  url: string;
  reason: string;
  kind: "tls" | "dns" | "timeout" | "refused" | "http" | "network" | "empty";
}

function classifyError(err: unknown): { reason: string; kind: FetchFailure["kind"] } {
  const e = err as { name?: string; message?: string; cause?: { code?: string; message?: string; cause?: { code?: string } } };
  const code = e?.cause?.code || e?.cause?.cause?.code || "";
  const msg = (e?.message || "") + " " + (e?.cause?.message || "") + " " + code;
  if (/ENOTFOUND|EAI_AGAIN/.test(msg)) return { reason: "Domain nicht auflösbar / DNS (" + code + ")", kind: "dns" };
  if (/ECONNREFUSED/i.test(msg)) return { reason: "Verbindung abgelehnt (ECONNREFUSED)", kind: "refused" };
  if (/ECONNRESET|UND_ERR_SOCKET|socket hang up|EPIPE/i.test(msg)) return { reason: "Verbindung vom Server abgebrochen (" + (code || "reset") + ")", kind: "network" };
  if (e?.name === "TimeoutError" || e?.name === "AbortError" || /TIMEOUT|timeout|aborted/i.test(msg)) {
    return { reason: "Zeitüberschreitung (" + (code || "timeout") + ")", kind: "timeout" };
  }
  if (/CERT|TLS|SSL|certificate|altname/i.test(msg)) {
    return { reason: "TLS-/Zertifikatsfehler (" + (code || "TLS") + ")", kind: "tls" };
  }
  return { reason: "Netzwerkfehler (" + (code || e?.message || "fetch failed") + ")", kind: "network" };
}

async function fetchViaOlostep(url: string, apiKey: string): Promise<{ html: string; statusCode: number } | null> {
  try {
    const res = await fetch("https://api.olostep.com/v1/scrapes", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ url_to_scrape: url, formats: ["html"] }),
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { result?: { html_content?: string }; html_content?: string };
    const html = data?.result?.html_content || data?.html_content;
    if (!html || typeof html !== "string") return null;
    return { html, statusCode: 200 };
  } catch {
    return null;
  }
}

async function fetchViaApify(url: string, token: string): Promise<{ html: string; statusCode: number } | null> {
  try {
    const endpoint = "https://api.apify.com/v2/acts/apify~cheerio-scraper/run-sync-get-dataset-items?token=" + encodeURIComponent(token) + "&timeout=15";
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        startUrls: [{ url }],
        maxRequestsPerCrawl: 1,
        pageFunction: "async function pageFunction(context) { return { url: context.request.url, html: context.body }; }",
      }),
      signal: AbortSignal.timeout(16000),
    });
    if (!res.ok) return null;
    const items = (await res.json()) as Array<{ html?: string }>;
    const html = items?.[0]?.html;
    if (!html || typeof html !== "string") return null;
    return { html, statusCode: 200 };
  } catch {
    return null;
  }
}

async function fetchDirect(
  url: string
): Promise<{ html: string; statusCode: number; finalUrl: string; headers: Record<string, string> }> {
  const res = await fetch(url, {
    headers: {
      "User-Agent": BROWSER_UA,
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "de-AT,de;q=0.9,en;q=0.8",
    },
    redirect: "follow",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  const html = await res.text();
  const headers: Record<string, string> = {};
  for (const h of ["server", "x-powered-by", "x-generator"]) {
    const v = res.headers.get(h);
    if (v) headers[h] = v;
  }
  return { html, statusCode: res.status, finalUrl: res.url || url, headers };
}

interface PageFetch {
  html: string;
  statusCode: number;
  finalUrl: string;
  provider: CrawlProvider;
  fetchTimeMs: number;
  headers?: Record<string, string>;
}

function looksLikeHtml(html: string): boolean {
  return Boolean(html && html.trim().length > 80);
}

/** Provider cascade for one URL: Olostep → Apify → direct browser-like fetch. Never throws. */
async function fetchPageHtml(
  url: string,
  warnings: string[],
  directOnly = false,
  failures?: FetchFailure[]
): Promise<PageFetch | null> {
  const start = Date.now();
  const olostepKey = directOnly ? undefined : process.env.OLOSTEP_API_KEY?.trim();
  const apifyToken = directOnly ? undefined : process.env.APIFY_TOKEN?.trim();

  if (olostepKey) {
    const olo = await fetchViaOlostep(url, olostepKey);
    if (olo && looksLikeHtml(olo.html)) {
      return { ...olo, finalUrl: url, provider: "olostep", fetchTimeMs: Date.now() - start };
    }
    warnings.push("Olostep scrape failed for " + url + "; trying next provider.");
  }
  if (apifyToken) {
    const api = await fetchViaApify(url, apifyToken);
    if (api && looksLikeHtml(api.html)) {
      return { ...api, finalUrl: url, provider: "apify", fetchTimeMs: Date.now() - start };
    }
    warnings.push("Apify scrape failed for " + url + "; trying direct fetch.");
  }

  try {
    const direct = await fetchDirect(url);
    if (direct.statusCode >= 400) {
      failures?.push({ url, reason: "HTTP " + direct.statusCode, kind: "http" });
    }
    return { ...direct, provider: "direct", fetchTimeMs: Date.now() - start };
  } catch (err) {
    const c = classifyError(err);
    failures?.push({ url, reason: c.reason, kind: c.kind });
    return null;
  }
}

/** Build ordered URL variants: original, root origin, www toggle, http fallback. */
export function buildUrlVariants(rootUrl: string): string[] {
  const out: string[] = [];
  const add = (u: string) => {
    if (!out.includes(u)) out.push(u);
  };
  let parsed: URL;
  try {
    parsed = new URL(rootUrl);
  } catch {
    return [rootUrl];
  }
  add(parsed.toString());
  if (parsed.pathname !== "/" || parsed.search) add(parsed.origin + "/");
  const host = parsed.hostname;
  const toggled = host.startsWith("www.") ? host.slice(4) : "www." + host;
  const toggle = new URL(parsed.toString());
  toggle.hostname = toggled;
  add(toggle.toString());
  if (parsed.protocol === "https:") {
    const http = new URL(parsed.toString());
    http.protocol = "http:";
    add(http.toString());
    const httpRoot = new URL(parsed.origin + "/");
    httpRoot.protocol = "http:";
    add(httpRoot.toString());
  }
  return out.slice(0, 5);
}

function uniqueStrings(items: string[], max = 10): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const clean = item.replace(/\s+/g, " ").trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
      if (out.length >= max) break;
    }
  }
  return out;
}

function parseHtml(
  url: string,
  role: PageRole,
  html: string,
  statusCode: number,
  provider: CrawlProvider,
  fetchTimeMs: number,
  responseHeaders?: Record<string, string>
): CrawledPage {
  const $ = cheerio.load(html);

  const title = $("title").first().text().replace(/\s+/g, " ").trim();
  const metaDescription =
    $('meta[name="description"]').attr("content")?.trim() ||
    $('meta[name="Description"]').attr("content")?.trim() ||
    "";
  const canonical = $('link[rel="canonical"]').attr("href")?.trim() || null;
  const viewport = $('meta[name="viewport"]').attr("content")?.trim() || null;
  const lang = $("html").attr("lang")?.trim() || null;
  const generatorMeta = $('meta[name="generator"]').attr("content")?.trim() || null;
  const assetUrls: string[] = [];
  $("script[src], link[href]").each((_, el) => {
    const v = $(el).attr("src") || $(el).attr("href");
    if (v) assetUrls.push(v.trim());
  });

  const h1s: string[] = [];
  const headings: { tag: string; text: string }[] = [];
  $("h1, h2, h3, h4").each((_, el) => {
    const tag = (el.tagName || "").toLowerCase();
    const text = $(el).text().replace(/\s+/g, " ").trim();
    if (text) {
      headings.push({ tag, text });
      if (tag === "h1") h1s.push(text);
    }
  });

  const ogTags: Record<string, string> = {};
  $('meta[property^="og:"]').each((_, el) => {
    const prop = $(el).attr("property");
    const content = $(el).attr("content");
    if (prop && content) ogTags[prop] = content.trim();
  });

  const jsonLd: unknown[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    const raw = $(el).text().trim();
    if (!raw) return;
    try {
      jsonLd.push(JSON.parse(raw));
    } catch {
      // Ignore malformed JSON-LD
    }
  });

  const telLinks: string[] = [];
  const mailtoLinks: string[] = [];
  const links: { href: string; text: string }[] = [];
  let emptyLinks = 0;

  $("a").each((_, el) => {
    const href = ($(el).attr("href") || "").trim();
    const text = $(el).text().replace(/\s+/g, " ").trim();
    if (!href || href === "#" || href.toLowerCase().startsWith("javascript:")) {
      if (!text && !$(el).find("img, svg").length) emptyLinks++;
      return;
    }
    if (href.toLowerCase().startsWith("tel:")) {
      telLinks.push(href.slice(4).trim());
      return;
    }
    if (href.toLowerCase().startsWith("mailto:")) {
      mailtoLinks.push(href.slice(7).split("?")[0].trim());
      return;
    }
    try {
      const resolved = new URL(href, url).toString();
      links.push({ href: resolved, text });
    } catch {
      // Ignore invalid URLs
    }
  });

  let imagesTotal = 0;
  let imagesWithAlt = 0;
  $("img").each((_, el) => {
    imagesTotal++;
    const alt = $(el).attr("alt");
    if (alt !== undefined && alt.trim().length > 0) imagesWithAlt++;
  });

  let inputsTotal = 0;
  let inputsWithLabel = 0;
  $("input, textarea, select").each((_, el) => {
    const type = ($(el).attr("type") || "").toLowerCase();
    if (["hidden", "submit", "button", "reset"].includes(type)) return;
    inputsTotal++;
    const id = $(el).attr("id");
    const aria = $(el).attr("aria-label") || $(el).attr("aria-labelledby");
    const hasForLabel = id ? $(`label[for="${id}"]`).length > 0 : false;
    const insideLabel = $(el).closest("label").length > 0;
    if (aria || hasForLabel || insideLabel) inputsWithLabel++;
  });

  let renderBlockingScripts = 0;
  let externalGoogleFonts = false;
  const trackersFound: string[] = [];

  $("head script[src]").each((_, el) => {
    const asyncAttr = $(el).attr("async");
    const deferAttr = $(el).attr("defer");
    const typeAttr = ($(el).attr("type") || "").toLowerCase();
    if (asyncAttr === undefined && deferAttr === undefined && typeAttr !== "module") {
      renderBlockingScripts++;
    }
  });

  $('link[href*="fonts.googleapis.com"], link[href*="fonts.gstatic.com"], style').each((_, el) => {
    const href = $(el).attr("href") || "";
    const txt = $(el).text() || "";
    if (/fonts\.(googleapis|gstatic)\.com/i.test(href) || /fonts\.(googleapis|gstatic)\.com/i.test(txt)) {
      externalGoogleFonts = true;
    }
  });

  const htmlLower = html.toLowerCase();
  const trackerSignatures: [string, RegExp][] = [
    ["Google Analytics / GTM", /googletagmanager\.com|google-analytics\.com|gtag\(/i],
    ["Meta / Facebook Pixel", /connect\.facebook\.net|fbq\(/i],
    ["Hotjar", /static\.hotjar\.com/i],
    ["Matomo", /matomo\.js|piwik\.js/i],
    ["TikTok Pixel", /analytics\.tiktok\.com/i],
  ];
  for (const [name, rx] of trackerSignatures) {
    if (rx.test(htmlLower)) trackersFound.push(name);
  }

  // Clone body text without scripts/styles
  const $body = cheerio.load(html);
  $body("script, style, noscript, svg").remove();
  const fullText = $body("body").text().replace(/\s+/g, " ").trim();
  const textSnippet = fullText.slice(0, 1200);

  // Regex extractions for NAP
  const phoneMatches =
    fullText.match(/(?:\+43|\+49|\+41|0043|0049|0)[\s./-]?\(?\d{1,5}\)?[\s./-]?\d{2,5}[\s./-]?\d{2,6}(?:[\s./-]?\d{1,4})?/g) ||
    [];
  const phonesFound = uniqueStrings(
    [...telLinks, ...phoneMatches].filter((p) => p.replace(/\D/g, "").length >= 7 && p.replace(/\D/g, "").length <= 16),
    6
  );

  const emailMatches = fullText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [];
  const emailsFound = uniqueStrings([...mailtoLinks, ...emailMatches], 6);

  // DACH street + postal code patterns (e.g. "Welthandelsplatz 1, 1020 Wien" or "1020 Wien")
  const addrMatches =
    fullText.match(
      /(?:[A-ZÄÖÜ][a-zäöüß-]+(?:straße|strasse|gasse|platz|weg|ring|allee|damm|kai|ufer|zeile|markt|str\.)\s+\d+[a-zA-Z]?(?:\/\d+)?(?:\s*,?\s*\d{4,5}\s+[A-ZÄÖÜ][a-zäöüß-]+)?|(?:A-|D-|CH-)?\d{4,5}\s+(?:Wien|Vienna|Graz|Linz|Salzburg|Innsbruck|Klagenfurt|Bregenz|Eisenstadt|St\.\s*Pölten|München|Berlin|Hamburg|Zürich|[A-ZÄÖÜ][a-zäöüß]{2,}))/g
    ) || [];
  const addressesFound = uniqueStrings(addrMatches, 5);

  const hoursMatches =
    fullText.match(
      /(?:Mo(?:ntag)?|Di(?:enstag)?|Mi(?:ttwoch)?|Do(?:nnerstag)?|Fr(?:eitag)?|Sa(?:mstag)?|So(?:nntag)?|Öffnungszeiten|Opening hours)[^.\n]{0,60}\d{1,2}[:.]\d{2}\s*[-–]\s*\d{1,2}[:.]\d{2}/gi
    ) || [];
  const hoursFound = uniqueStrings(hoursMatches, 5);

  return {
    url,
    role,
    statusCode,
    fetchTimeMs,
    htmlBytes: Buffer.byteLength(html, "utf8"),
    provider,
    title,
    metaDescription,
    canonical,
    viewport,
    lang,
    h1s,
    headings: headings.slice(0, 30),
    ogTags,
    jsonLd,
    telLinks: uniqueStrings(telLinks, 5),
    mailtoLinks: uniqueStrings(mailtoLinks, 5),
    phonesFound,
    emailsFound,
    addressesFound,
    hoursFound,
    imagesTotal,
    imagesWithAlt,
    inputsTotal,
    inputsWithLabel,
    emptyLinks,
    renderBlockingScripts,
    externalGoogleFonts,
    trackersFound,
    responseHeaders: responseHeaders || {},
    generatorMeta,
    assetUrls: assetUrls.slice(0, 120),
    textSnippet,
    fullText: fullText.slice(0, 15000),
    links: links.slice(0, 120),
  };
}

function classifyRole(url: string, linkText: string): PageRole | null {
  const combined = `${url} ${linkText}`.toLowerCase();
  if (/impressum|imprint|legal-notice|offenlegung/.test(combined)) return "impressum";
  if (/datenschutz|privacy|dsgvo|gdpr/.test(combined)) return "datenschutz";
  if (/kontakt|contact|anfahrt|standort/.test(combined)) return "kontakt";
  if (/über-uns|ueber-uns|about|team|unternehmen/.test(combined)) return "about";
  return null;
}

export async function crawlSite(
  rawUrl: string,
  onProgress?: (msg: string) => void,
  options?: { directOnly?: boolean }
): Promise<CrawlResult> {
  const directOnly = Boolean(options?.directOnly);
  const start = Date.now();
  const warnings: string[] = [];
  const failures: FetchFailure[] = [];
  let rootUrl: string;
  try {
    rootUrl = normalizeUrl(rawUrl);
  } catch {
    rootUrl = "https://invalid.localhost/";
    failures.push({ url: rawUrl, reason: "Ungültige URL", kind: "network" });
  }
  let rootOrigin = new URL(rootUrl).origin;

  onProgress?.(`Fetching homepage ${rootUrl}...`);
  let homeRaw: PageFetch | null = null;
  const variants = failures.length ? [] : buildUrlVariants(rootUrl);
  for (const variant of variants) {
    const attempt = await fetchPageHtml(variant, warnings, directOnly, failures);
    if (attempt && attempt.statusCode < 400 && looksLikeHtml(attempt.html)) {
      homeRaw = attempt;
      if (variant !== rootUrl) {
        warnings.push(`Homepage ${rootUrl} not usable; loaded variant ${variant} instead.`);
        onProgress?.(`Retry succeeded with ${variant}`);
      }
      break;
    }
    if (attempt && attempt.statusCode < 400 && !looksLikeHtml(attempt.html)) {
      failures.push({ url: variant, reason: "Leere Antwort", kind: "empty" });
    }
  }

  if (!homeRaw) {
    const reason = summarizeFailures(failures);
    return {
      rootUrl,
      provider: "unreachable-fallback",
      pages: [syntheticPage(rootUrl, rawUrl, "")],
      discoveredLinks: [],
      durationMs: Date.now() - start,
      warnings,
      unreachable: true,
      unreachableReason: reason,
      fetchFailures: failures,
      httpsBroken: failures.some((f) => f.kind === "tls"),
    };
  }

  const httpsBroken =
    failures.some((f) => f.kind === "tls") ||
    (rootUrl.startsWith("https://") && homeRaw.finalUrl.startsWith("http://"));
  if (httpsBroken) {
    warnings.push("HTTPS/TLS failed for the requested URL; content was loaded via a fallback (http or provider).");
  }

  const homePage = parseHtml(
    homeRaw.finalUrl || rootUrl,
    "home",
    homeRaw.html,
    homeRaw.statusCode,
    homeRaw.provider,
    homeRaw.fetchTimeMs,
    homeRaw.headers
  );
  try {
    rootOrigin = new URL(homePage.url).origin;
  } catch {
    // keep original origin
  }

  // Discover up to 4 priority subpages (Impressum, Datenschutz, Kontakt, About)
  const roleOrder: PageRole[] = ["impressum", "datenschutz", "kontakt", "about"];
  const pickedByRole = new Map<PageRole, string>();
  const seenUrls = new Set<string>([homePage.url.replace(/\/$/, "")]);

  for (const link of homePage.links) {
    try {
      const parsed = new URL(link.href);
      if (parsed.origin !== rootOrigin) continue;
      if (/\.(pdf|jpg|jpeg|png|gif|svg|webp|zip|mp4)$/i.test(parsed.pathname)) continue;
      parsed.hash = "";
      const clean = parsed.toString().replace(/\/$/, "");
      if (seenUrls.has(clean)) continue;

      const role = classifyRole(parsed.pathname, link.text);
      if (role && !pickedByRole.has(role)) {
        pickedByRole.set(role, parsed.toString());
        seenUrls.add(clean);
      }
    } catch {
      // ignore
    }
  }

  // Probe common DACH paths if Impressum/Datenschutz wasn't found in homepage links
  const candidates: { role: PageRole; url: string }[] = [];
  for (const role of roleOrder) {
    const found = pickedByRole.get(role);
    if (found) candidates.push({ role, url: found });
  }

  const probePaths: { role: PageRole; path: string }[] = [
    { role: "impressum", path: "/impressum" },
    { role: "datenschutz", path: "/datenschutz" },
  ];
  for (const probe of probePaths) {
    if (!pickedByRole.has(probe.role) && candidates.length < MAX_PAGES - 1) {
      const probeUrl = new URL(probe.path, rootOrigin).toString();
      if (!seenUrls.has(probeUrl.replace(/\/$/, ""))) {
        candidates.push({ role: probe.role, url: probeUrl });
        seenUrls.add(probeUrl.replace(/\/$/, ""));
      }
    }
  }

  const toCrawl = candidates.slice(0, MAX_PAGES - 1);
  const pages: CrawledPage[] = [homePage];
  const discoveredLinks: { role: PageRole; url: string }[] = [...toCrawl];

  if (toCrawl.length > 0) {
    onProgress?.(`Crawling ${toCrawl.length} discovered DACH/contact pages (max ${MAX_PAGES} total)...`);
    const results = await Promise.allSettled(
      toCrawl.map(async (item) => {
        const res = await fetchPageHtml(item.url, warnings, directOnly);
        if (!res || res.statusCode >= 400) {
          return null;
        }
        return parseHtml(res.finalUrl, item.role, res.html, res.statusCode, res.provider, res.fetchTimeMs, res.headers);
      })
    );

    for (const r of results) {
      if (r.status === "fulfilled" && r.value) {
        pages.push(r.value);
      }
    }
  }

  return {
    rootUrl: homePage.url,
    provider: homePage.provider,
    pages,
    discoveredLinks,
    durationMs: Date.now() - start,
    warnings,
    httpsBroken: httpsBroken || undefined,
    fetchFailures: failures.length ? failures : undefined,
  };
}

function summarizeFailures(failures: FetchFailure[]): string {
  if (!failures.length) return "fetch failed";
  const uniq: string[] = [];
  for (const f of failures) {
    const label = f.reason + " @ " + f.url;
    if (!uniq.includes(label)) uniq.push(label);
  }
  return uniq.slice(0, 3).join("; ");
}

export function syntheticPage(url: string, label: string, text: string): CrawledPage {
  let safeUrl = url;
  try {
    new URL(safeUrl);
  } catch {
    safeUrl = "https://research.invalid/";
  }
  return {
    url: safeUrl,
    role: "home",
    statusCode: 0,
    fetchTimeMs: 0,
    htmlBytes: 0,
    provider: "unreachable-fallback",
    title: label,
    metaDescription: "",
    canonical: null,
    viewport: null,
    lang: null,
    h1s: [],
    headings: [],
    ogTags: {},
    jsonLd: [],
    telLinks: [],
    mailtoLinks: [],
    phonesFound: [],
    emailsFound: [],
    addressesFound: [],
    hoursFound: [],
    imagesTotal: 0,
    imagesWithAlt: 0,
    inputsTotal: 0,
    inputsWithLabel: 0,
    emptyLinks: 0,
    renderBlockingScripts: 0,
    externalGoogleFonts: false,
    trackersFound: [],
    responseHeaders: {},
    generatorMeta: null,
    assetUrls: [],
    textSnippet: text.slice(0, 1200),
    fullText: text.slice(0, 15000),
    links: [],
  };
}
