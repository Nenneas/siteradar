import { AppLang, AuditResult, CrawlResult, FixBundle, MapsListing } from "./types";

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildHeadSeoSnippet(crawl: CrawlResult, maps: MapsListing, audit: AuditResult): string {
  const home = crawl.pages[0];
  const name = maps.name || audit.extractedNap.name || new URL(crawl.rootUrl).hostname;
  const cityHint = maps.address?.match(/\d{4,5}\s+[A-ZÄÖÜ][a-zäöüß-]+/)?.[0] || "Wien";
  const category = maps.categories?.[0] || "Local Business";
  const title =
    home.title && home.title.length >= 20 && home.title.length <= 65
      ? home.title
      : `${name} | ${category} in ${cityHint}`.slice(0, 62);
  const desc =
    home.metaDescription && home.metaDescription.length >= 80 && home.metaDescription.length <= 160
      ? home.metaDescription
      : `${name} in ${cityHint} — ${category}. Aktuelle Öffnungszeiten, Adresse und direkter Kontakt.`.slice(0, 155);

  return `<!-- Copy-ready <head> Local SEO & Open Graph Patch -->
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(desc)}" />
<link rel="canonical" href="${escapeHtml(crawl.rootUrl)}" />
<meta property="og:type" content="website" />
<meta property="og:title" content="${escapeHtml(title)}" />
<meta property="og:description" content="${escapeHtml(desc)}" />
<meta property="og:url" content="${escapeHtml(crawl.rootUrl)}" />
<meta property="og:locale" content="de_AT" />`;
}

function buildLocalBusinessJsonLd(crawl: CrawlResult, maps: MapsListing, audit: AuditResult): string {
  const name = maps.name || audit.extractedNap.name || new URL(crawl.rootUrl).hostname;
  const rawAddress = maps.address || audit.extractedNap.address || "Musterstraße 1, 1020 Wien, Austria";
  const postalMatch = rawAddress.match(/(\d{4,5})\s+([A-ZÄÖÜ][a-zäöüß-]+)/);
  const street = rawAddress.split(",")[0]?.trim() || rawAddress;
  const phone = maps.phone || audit.extractedNap.phone || "+43 1 000000";
  const email = audit.extractedNap.email || undefined;

  const schema: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name,
    url: crawl.rootUrl,
    telephone: phone,
    ...(email ? { email } : {}),
    address: {
      "@type": "PostalAddress",
      streetAddress: street,
      postalCode: postalMatch?.[1] || "1020",
      addressLocality: postalMatch?.[2] || "Wien",
      addressCountry: "AT",
    },
    ...(maps.hours || audit.extractedNap.hours
      ? { openingHours: maps.hours || audit.extractedNap.hours }
      : {}),
    ...(maps.rating && maps.reviewCount
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: maps.rating,
            reviewCount: maps.reviewCount,
          },
        }
      : {}),
    ...(maps.mapsUrl ? { hasMap: maps.mapsUrl } : {}),
  };

  return `<script type="application/ld+json">
${JSON.stringify(schema, null, 2)}
</script>`;
}

function buildContactCtaHtml(crawl: CrawlResult, maps: MapsListing, audit: AuditResult): string {
  const name = maps.name || audit.extractedNap.name || new URL(crawl.rootUrl).hostname;
  const phone = maps.phone || audit.extractedNap.phone || "+43 1 000000";
  const telHref = phone.replace(/[^+\d]/g, "");
  const address = maps.address || audit.extractedNap.address || "Adresse bitte ergänzen";
  const hours = maps.hours || audit.extractedNap.hours || "Mo–Fr: 09:00–18:00";

  return `<!-- Copy-ready Mobile Click-to-Call & NAP Consistency Block -->
<section aria-label="Kontakt und Öffnungszeiten" style="padding:1.25rem;border:1px solid #e5e7eb;border-radius:12px;max-width:560px;font-family:system-ui,sans-serif;">
  <h2 style="margin:0 0 0.5rem;font-size:1.15rem;">${escapeHtml(name)}</h2>
  <p style="margin:0.25rem 0;"><strong>Adresse:</strong> ${escapeHtml(address)}</p>
  <p style="margin:0.25rem 0;"><strong>Öffnungszeiten:</strong> ${escapeHtml(hours)}</p>
  <div style="margin-top:0.85rem;display:flex;gap:0.75rem;flex-wrap:wrap;">
    <a href="tel:${escapeHtml(telHref)}" style="display:inline-block;padding:0.65rem 1.1rem;background:#111827;color:#fff;text-decoration:none;border-radius:8px;font-weight:600;">
      Jetzt anrufen: ${escapeHtml(phone)}
    </a>
    <a href="/impressum" style="padding:0.65rem 0.9rem;color:#374151;text-decoration:underline;">Impressum</a>
    <a href="/datenschutz" style="padding:0.65rem 0.9rem;color:#374151;text-decoration:underline;">Datenschutz</a>
  </div>
</section>`;
}

function buildDachChecklist(crawl: CrawlResult, audit: AuditResult): FixBundle["dachChecklist"] {
  const hasImpressum = crawl.pages.some((p) => p.role === "impressum");
  const hasPrivacy = crawl.pages.some((p) => p.role === "datenschutz");
  const anyGFonts = crawl.pages.some((p) => p.externalGoogleFonts);
  const trackers = Array.from(new Set(crawl.pages.flatMap((p) => p.trackersFound)));

  return [
    {
      item: "Impressum (§ 5 ECG / § 25 MedienG / § 5 DDG)",
      status: hasImpressum ? "ok" : "missing",
      detail: hasImpressum
        ? "Reachable Impressum page found."
        : "Add a clearly labeled footer link to /impressum with full company name, address, and contact details.",
    },
    {
      item: "Datenschutzerklärung (DSGVO Art. 13)",
      status: hasPrivacy ? "ok" : "missing",
      detail: hasPrivacy
        ? "Reachable privacy notice found."
        : "Publish a GDPR/DSGVO privacy policy at /datenschutz and link it from every page footer.",
    },
    {
      item: "Physical Postal Address & Rapid Contact",
      status: audit.extractedNap.address && (audit.extractedNap.email || audit.extractedNap.phone) ? "ok" : "missing",
      detail:
        audit.extractedNap.address && (audit.extractedNap.email || audit.extractedNap.phone)
          ? `Detected ${audit.extractedNap.address} + direct contact.`
          : "Ensure street address, postal code, email, and phone are shown in plain text on /impressum.",
    },
    {
      item: "UID-Nummer (ATU…) / Firmenbuchnummer (FN…)",
      status: audit.extractedNap.uidNumber || audit.extractedNap.firmenbuch ? "ok" : "warning",
      detail:
        audit.extractedNap.uidNumber || audit.extractedNap.firmenbuch
          ? `Found: ${[audit.extractedNap.uidNumber, audit.extractedNap.firmenbuch].filter(Boolean).join(", ")}`
          : "Add UID (ATU…) and/or Firmenbuchnummer (FN…) + WKO Kammermitgliedschaft if applicable to your business form.",
    },
    {
      item: "Self-Hosted Fonts (No Remote Google Fonts)",
      status: anyGFonts ? "warning" : "ok",
      detail: anyGFonts
        ? "Remote Google Fonts detected — download WOFF2 files and serve locally to avoid GDPR IP transfer."
        : "No external Google Fonts requests detected.",
    },
    {
      item: "Third-Party Analytics / Marketing Consent",
      status: trackers.length > 0 ? "warning" : "ok",
      detail:
        trackers.length > 0
          ? `Trackers detected (${trackers.join(", ")}) — ensure opt-in consent blocks them before approval.`
          : "No major third-party ad/analytics trackers detected in initial HTML.",
    },
  ];
}

function buildMarkdownReport(
  crawl: CrawlResult,
  maps: MapsListing,
  audit: AuditResult,
  executiveSummary: string,
  prioritizedFixes: FixBundle["prioritizedFixes"],
  headSeoSnippet: string,
  localBusinessJsonLd: string,
  contactCtaHtml: string,
  dachChecklist: FixBundle["dachChecklist"]
): string {
  const catRows = audit.categories
    .map((c) => `| ${c.label} | ${c.weight}% | **${c.score}/100** | ${c.summary} |`)
    .join("\n");

  const napRows = audit.napDiff
    .map(
      (r) =>
        `| ${r.field} | ${r.mapsValue || "—"} | ${r.websiteValue || "—"} | ${r.status.toUpperCase()} | ${r.detail} |`
    )
    .join("\n");

  const fixList = prioritizedFixes
    .map(
      (f) =>
        `${f.rank}. **[${f.severity.toUpperCase()}] ${f.title}**\n   - *Impact:* ${f.businessImpact}\n   - *Action:* ${f.action}`
    )
    .join("\n");

  const dachRows = dachChecklist
    .map((d) => `- [${d.status === "ok" ? "x" : " "}] **${d.item}** (${d.status.toUpperCase()}): ${d.detail}`)
    .join("\n");

  return `# Local SME Website Audit & Fix Report

- **Audited URL:** ${crawl.rootUrl}
- **Overall Score:** **${audit.overallScore}/100 (Grade ${audit.grade})**
- **Pages Crawled:** ${crawl.pages.length} (via ${crawl.provider})
- **Google Maps Status:** ${maps.status} (${maps.provider})

## Executive Summary
${executiveSummary}

## Category Breakdown
| Category | Weight | Score | Summary |
|---|---:|---:|---|
${catRows}

## Google Maps vs. Website NAP Consistency
| Field | Google Maps | Website | Status | Detail |
|---|---|---|---|---|
${napRows}

## Top Prioritized Fixes
${fixList || "No critical issues detected — maintain regular checks."}

## DACH Compliance Checklist
> ${audit.dachDisclaimer}

${dachRows}

## Copy-Ready Patch 1: \`<head>\` Local SEO & Open Graph
${"\x60\x60\x60"}html
${headSeoSnippet}
${"\x60\x60\x60"}

## Copy-Ready Patch 2: \`LocalBusiness\` JSON-LD
${"\x60\x60\x60"}html
${localBusinessJsonLd}
${"\x60\x60\x60"}

## Copy-Ready Patch 3: Mobile Click-to-Call & NAP Block
${"\x60\x60\x60"}html
${contactCtaHtml}
${"\x60\x60\x60"}
`;
}

export async function generateFixes(
  crawl: CrawlResult,
  maps: MapsListing,
  audit: AuditResult,
  lang: AppLang = "de"
): Promise<FixBundle> {
  const headSeoSnippet = buildHeadSeoSnippet(crawl, maps, audit);
  const localBusinessJsonLd = buildLocalBusinessJsonLd(crawl, maps, audit);
  const contactCtaHtml = buildContactCtaHtml(crawl, maps, audit);
  const dachChecklist = buildDachChecklist(crawl, audit);

  // Deterministic fallback summary & top fixes
  const fallbackFixes: FixBundle["prioritizedFixes"] = audit.issues.slice(0, 6).map((issue, idx) => ({
    rank: idx + 1,
    severity: issue.severity,
    title: issue.title,
    businessImpact: issue.impact,
    action: issue.explanation,
  }));

  const criticalCount = audit.issues.filter((i) => i.severity === "critical").length;
  const highCount = audit.issues.filter((i) => i.severity === "high").length;
  const fallbackSummary =
    lang === "de"
      ? `${crawl.rootUrl} erreicht ${audit.overallScore}/100 Punkte (Note ${audit.grade}) über ${crawl.pages.length} geprüfte Seite(n). ` +
        `Es wurden ${criticalCount} kritische und ${highCount} wichtige Punkte bei Recht/Impressum, Google-Maps-Abgleich, lokaler Sichtbarkeit und Mobilfreundlichkeit gefunden. ` +
        (audit.issues[0]
          ? `Wichtigster Sofort-Hebel: ${audit.issues[0].ownerTitle}.`
          : "Die wichtigsten Grundlagen für lokale Kunden sehen bereits sehr gut aus.")
      : `${crawl.rootUrl} scored ${audit.overallScore}/100 (Grade ${audit.grade}) across ${crawl.pages.length} checked page(s). ` +
        `Found ${criticalCount} critical and ${highCount} high-priority items across Legal & Trust, Google Maps Match, Google/AI visibility, and Mobile usability. ` +
        (audit.issues[0]
          ? `Top immediate win: ${audit.issues[0].ownerTitle}.`
          : "Core local business website fundamentals look solid.");

  const apiKey = process.env.XAI_API_KEY?.trim();
  const model = process.env.GROK_MODEL?.trim() || "grok-3-mini";

  if (apiKey) {
    try {
      const compactPrompt = {
        url: crawl.rootUrl,
        overallScore: audit.overallScore,
        grade: audit.grade,
        categories: audit.categories.map((c) => ({ label: c.label, score: c.score })),
        mapsStatus: maps.status,
        napMismatches: audit.napDiff.filter((r) => r.status !== "match" && r.status !== "unavailable"),
        topIssues: audit.issues.slice(0, 8).map((i) => ({
          severity: i.severity,
          category: i.category,
          title: i.title,
          explanation: i.explanation,
        })),
      };

      const res = await fetch("https://api.x.ai/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          response_format: { type: "json_object" },
          messages: [
            {
              role: "system",
              content:
                lang === "de"
                  ? "Du bist ein praxisnaher Website-Berater für lokale Betriebe in Österreich/DACH. Antworte in klarem, verständlichem Deutsch (ohne IT-Fachchinesisch) als striktes JSON mit den Schlüsseln: executiveSummary (2–3 knackige Sätze zum Kundennutzen) und prioritizedFixes (bis zu 5 Objekte: { rank, severity, title, businessImpact, action })."
                  : "You are an expert DACH Local SME Web Consultant. Return strict JSON in plain business English with keys: executiveSummary (2-3 punchy sentences focusing on customer & local-search impact) and prioritizedFixes (up to 5 objects: { rank, severity, title, businessImpact, action }).",
            },
            {
              role: "user",
              content: JSON.stringify(compactPrompt),
            },
          ],
        }),
        signal: AbortSignal.timeout(15000),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = data.choices?.[0]?.message?.content;
        if (content) {
          const parsed = JSON.parse(content) as {
            executiveSummary?: string;
            prioritizedFixes?: FixBundle["prioritizedFixes"];
          };
          const summary = parsed.executiveSummary?.trim() || fallbackSummary;
          const fixes =
            Array.isArray(parsed.prioritizedFixes) && parsed.prioritizedFixes.length > 0
              ? parsed.prioritizedFixes.slice(0, 6)
              : fallbackFixes;

          return {
            generator: "grok",
            model,
            executiveSummary: summary,
            prioritizedFixes: fixes,
            headSeoSnippet,
            localBusinessJsonLd,
            contactCtaHtml,
            dachChecklist,
            markdownReport: buildMarkdownReport(
              crawl,
              maps,
              audit,
              summary,
              fixes,
              headSeoSnippet,
              localBusinessJsonLd,
              contactCtaHtml,
              dachChecklist
            ),
          };
        }
      }
    } catch {
      // Fall back cleanly to deterministic generator
    }
  }

  return {
    generator: "deterministic",
    executiveSummary: fallbackSummary,
    prioritizedFixes: fallbackFixes,
    headSeoSnippet,
    localBusinessJsonLd,
    contactCtaHtml,
    dachChecklist,
    markdownReport: buildMarkdownReport(
      crawl,
      maps,
      audit,
      fallbackSummary,
      fallbackFixes,
      headSeoSnippet,
      localBusinessJsonLd,
      contactCtaHtml,
      dachChecklist
    ),
  };
}
