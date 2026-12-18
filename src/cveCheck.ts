import { logger } from "./logger";
import { AppLang, CrawledPage, SecurityAdvisory } from "./types";

interface DetectedNpmLib {
  name: string;
  version: string;
  source: string;
}

interface OsvVuln {
  id: string;
  aliases?: string[];
  summary?: string;
  database_specific?: { severity?: string };
  affected?: Array<{
    ranges?: Array<{
      events?: Array<{ fixed?: string }>;
    }>;
  }>;
}

const NPM_LIB_PATTERNS: Array<{ name: string; rx: RegExp }> = [
  { name: "jquery", rx: /jquery(?:-migrate)?[/@._-]v?(\d+\.\d+(?:\.\d+)?)/i },
  { name: "bootstrap", rx: /bootstrap[/@._-]v?(\d+\.\d+(?:\.\d+)?)/i },
  { name: "lodash", rx: /lodash[/@._-]v?(\d+\.\d+(?:\.\d+)?)/i },
  { name: "angular", rx: /angular(?:\.min)?[/@._-]v?(\d+\.\d+(?:\.\d+)?)/i },
  { name: "moment", rx: /moment[/@._-]v?(\d+\.\d+(?:\.\d+)?)/i },
  { name: "swiper", rx: /swiper[/@._-]v?(\d+\.\d+(?:\.\d+)?)/i },
  { name: "slick-carousel", rx: /slick[/@._-]v?(\d+\.\d+(?:\.\d+)?)/i },
  { name: "axios", rx: /axios[/@._-]v?(\d+\.\d+(?:\.\d+)?)/i },
];

function extractNpmLibraries(assetUrls: string[]): DetectedNpmLib[] {
  const found = new Map<string, DetectedNpmLib>();
  for (const url of assetUrls) {
    for (const pat of NPM_LIB_PATTERNS) {
      const m = url.match(pat.rx);
      if (m && m[1]) {
        const ver = m[1].split(".").length === 2 ? `${m[1]}.0` : m[1];
        const key = `${pat.name}@${ver}`;
        if (!found.has(key)) {
          found.set(key, { name: pat.name, version: ver, source: url.slice(0, 120) });
        }
      }
    }
    // Also check ?ver=X.Y.Z on known libraries (very common on WordPress sites)
    const verParam = url.match(/[?&]ver=(\d+\.\d+(?:\.\d+)?)/i);
    if (verParam && verParam[1]) {
      for (const pat of NPM_LIB_PATTERNS) {
        if (url.toLowerCase().includes(pat.name.replace("-carousel", ""))) {
          const ver = verParam[1].split(".").length === 2 ? `${verParam[1]}.0` : verParam[1];
          const key = `${pat.name}@${ver}`;
          if (!found.has(key)) {
            found.set(key, { name: pat.name, version: ver, source: url.slice(0, 120) });
          }
        }
      }
    }
  }
  return Array.from(found.values()).slice(0, 6);
}

function compareSemver(a: string, b: string): number {
  const pa = a.split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) < (pb[i] || 0)) return -1;
    if ((pa[i] || 0) > (pb[i] || 0)) return 1;
  }
  return 0;
}

function checkPassiveCmsAndRuntime(home: CrawledPage, lang: AppLang): SecurityAdvisory[] {
  const isDe = lang === "de";
  const advisories: SecurityAdvisory[] = [];
  const gen = home.generatorMeta || home.responseHeaders?.["x-generator"] || "";
  const poweredBy = home.responseHeaders?.["x-powered-by"] || "";
  const server = home.responseHeaders?.["server"] || "";

  const cmsChecks: Array<{ name: string; rx: RegExp; minSafe: string; url: string }> = [
    { name: "WordPress", rx: /WordPress\s+(\d+\.\d+(?:\.\d+)?)/i, minSafe: "6.4.0", url: "https://wordpress.org/download/releases/" },
    { name: "Drupal", rx: /Drupal\s+(\d+(?:\.\d+)?)/i, minSafe: "10.0.0", url: "https://www.drupal.org/security" },
    { name: "Joomla", rx: /Joomla!?\s+(\d+\.\d+(?:\.\d+)?)/i, minSafe: "4.4.0", url: "https://downloads.joomla.org/" },
    { name: "TYPO3", rx: /TYPO3\s+(?:CMS\s+)?(\d+(?:\.\d+)?)/i, minSafe: "12.0.0", url: "https://get.typo3.org/" },
  ];

  for (const cms of cmsChecks) {
    const m = gen.match(cms.rx);
    if (m && m[1] && compareSemver(m[1], cms.minSafe) < 0) {
      advisories.push({
        component: cms.name,
        version: m[1],
        ecosystem: "cms",
        severity: "high",
        cveIds: [],
        fixedVersion: cms.minSafe + "+",
        advisoryUrl: cms.url,
        ownerSummary: isDe
          ? `Veraltete ${cms.name}-Version (${m[1]}) erkannt — Sicherheits-Update empfohlen.`
          : `Outdated ${cms.name} version (${m[1]}) detected — security update recommended.`,
        techDetail: `Passive <meta name="generator"> disclosed ${cms.name} ${m[1]} (below supported baseline ${cms.minSafe}).`,
        recommendation: isDe
          ? `${cms.name} und Plugins auf aktuelle unterstützte Version (${cms.minSafe}+) aktualisieren.`
          : `Update ${cms.name} core and plugins to a supported release (${cms.minSafe}+).`,
      });
    }
  }

  const phpMatch = `${poweredBy} ${server}`.match(/PHP\/(\d+\.\d+(?:\.\d+)?)/i);
  if (phpMatch && phpMatch[1] && compareSemver(phpMatch[1], "8.1.0") < 0) {
    advisories.push({
      component: "PHP",
      version: phpMatch[1],
      ecosystem: "runtime",
      severity: "high",
      cveIds: [],
      fixedVersion: "8.2+",
      advisoryUrl: "https://www.php.net/supported-versions.php",
      ownerSummary: isDe
        ? `Veraltete Server-Software (PHP ${phpMatch[1]}) erkannt — Sicherheits-Update beim Hoster empfohlen.`
        : `End-of-life server runtime (PHP ${phpMatch[1]}) disclosed — hosting update recommended.`,
      techDetail: `Passive HTTP response header disclosed PHP/${phpMatch[1]} (end-of-life, no active security patches).`,
      recommendation: isDe
        ? "Im Hosting-Panel auf PHP 8.2 oder 8.3 umstellen und den X-Powered-By Header ausblenden."
        : "Upgrade hosting runtime to PHP 8.2+ and disable exposing the X-Powered-By header.",
    });
  }

  return advisories;
}

async function queryOsvForLib(lib: DetectedNpmLib, lang: AppLang): Promise<SecurityAdvisory | null> {
  const isDe = lang === "de";
  try {
    const res = await fetch("https://api.osv.dev/v1/query", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        package: { name: lib.name, ecosystem: "npm" },
        version: lib.version,
      }),
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { vulns?: OsvVuln[] };
    const vulns = data.vulns || [];
    if (!vulns.length) return null;

    const cveIds: string[] = [];
    let fixedVersion: string | undefined;
    let severity: SecurityAdvisory["severity"] = "medium";

    for (const v of vulns.slice(0, 5)) {
      const cve = v.aliases?.find((a) => a.startsWith("CVE-")) || v.id;
      if (!cveIds.includes(cve)) cveIds.push(cve);
      const sevRaw = (v.database_specific?.severity || "").toUpperCase();
      if (sevRaw === "CRITICAL") severity = "critical";
      else if (sevRaw === "HIGH" && severity !== "critical") severity = "high";

      if (!fixedVersion) {
        for (const aff of v.affected || []) {
          for (const rng of aff.ranges || []) {
            const fix = rng.events?.find((e) => e.fixed)?.fixed;
            if (fix) {
              fixedVersion = fix;
              break;
            }
          }
          if (fixedVersion) break;
        }
      }
    }

    const firstId = vulns[0].id;
    return {
      component: lib.name,
      version: lib.version,
      ecosystem: "npm",
      severity,
      cveIds,
      fixedVersion,
      advisoryUrl: `https://osv.dev/vulnerability/${firstId}`,
      ownerSummary: isDe
        ? `Veralteter Website-Baustein (${lib.name} ${lib.version}) mit ${vulns.length} bekannten Sicherheitshinweis(en) — Update empfohlen.`
        : `Outdated website component (${lib.name} ${lib.version}) with ${vulns.length} known security advisory(ies) — update recommended.`,
      techDetail: `Passively detected ${lib.name}@${lib.version} in HTML asset (${lib.source}). Matched ${vulns.length} OSV advisory(ies): ${cveIds.join(", ")}.`,
      recommendation: fixedVersion
        ? isDe
          ? `${lib.name} auf Version ${fixedVersion} oder neuer aktualisieren.`
          : `Update ${lib.name} to version ${fixedVersion} or later.`
        : isDe
          ? `${lib.name} auf die neueste stabile Version aktualisieren.`
          : `Update ${lib.name} to the latest maintained release.`,
    };
  } catch {
    return null;
  }
}

export async function runPassiveCveCheck(home: CrawledPage, lang: AppLang = "de"): Promise<SecurityAdvisory[]> {
  const advisories: SecurityAdvisory[] = checkPassiveCmsAndRuntime(home, lang);
  const libs = extractNpmLibraries(home.assetUrls || []);
  if (libs.length > 0) {
    logger.info("security", `Passively checking ${libs.length} detected frontend library(ies) via OSV.dev: ${libs.map((l) => l.name + "@" + l.version).join(", ")}`);
    const osvResults = await Promise.all(libs.map((lib) => queryOsvForLib(lib, lang)));
    for (const r of osvResults) {
      if (r) advisories.push(r);
    }
  }
  return advisories;
}
