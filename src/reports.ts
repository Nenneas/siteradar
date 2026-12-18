import {
  AppLang,
  AuditResult,
  CrawlResult,
  DualReports,
  FixBundle,
  MapsListing,
  PartnerFooter,
} from "./types";

function esc(str: string | null | undefined): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function scoreColor(score: number): string {
  if (score >= 75) return "#15803d";
  if (score >= 50) return "#b45309";
  return "#b91c1c";
}

function buildPrintStyles(): string {
  return `
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px 20px 60px;
      background: #f8fafc;
      color: #0f172a;
      font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      line-height: 1.55;
    }
    .sheet {
      max-width: 880px;
      margin: 0 auto;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 16px;
      padding: 32px 36px;
      box-shadow: 0 8px 30px rgba(15, 23, 42, 0.06);
    }
    .print-bar {
      max-width: 880px;
      margin: 0 auto 14px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
    }
    .print-btn {
      background: #0f172a;
      color: #ffffff;
      border: none;
      border-radius: 10px;
      padding: 10px 18px;
      font-weight: 600;
      font-size: 0.9rem;
      cursor: pointer;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 20px;
      border-bottom: 2px solid #e2e8f0;
      padding-bottom: 18px;
      margin-bottom: 22px;
    }
    .brand-tag {
      display: inline-block;
      background: #e0f2fe;
      color: #0369a1;
      font-weight: 700;
      font-size: 0.75rem;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      padding: 4px 10px;
      border-radius: 999px;
      margin-bottom: 8px;
    }
    h1 { margin: 0 0 4px; font-size: 1.55rem; }
    h2 { margin: 24px 0 10px; font-size: 1.12rem; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; }
    .meta { color: #475569; font-size: 0.88rem; margin: 0; }
    .score-box {
      text-align: center;
      min-width: 120px;
      padding: 12px 16px;
      border-radius: 14px;
      background: #f1f5f9;
      border: 1px solid #cbd5e1;
    }
    .score-big { font-size: 2rem; font-weight: 800; line-height: 1.1; }
    .score-sub { font-size: 0.78rem; color: #475569; font-weight: 600; }
    .summary-box {
      background: #f8fafc;
      border-left: 4px solid #0284c7;
      padding: 14px 16px;
      border-radius: 8px;
      margin: 14px 0 20px;
      font-size: 0.95rem;
    }
    .cat-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; margin: 14px 0; }
    .cat-card { border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px 14px; background: #ffffff; }
    .cat-head { display: flex; justify-content: space-between; font-weight: 700; font-size: 0.9rem; margin-bottom: 6px; }
    .bar { height: 8px; background: #e2e8f0; border-radius: 999px; overflow: hidden; }
    .bar-in { height: 100%; border-radius: 999px; }
    .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 12px; }
    .good-box { background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 10px; padding: 14px; }
    .bad-box { background: #fef2f2; border: 1px solid #fecaca; border-radius: 10px; padding: 14px; }
    .good-box h3, .bad-box h3 { margin: 0 0 8px; font-size: 0.95rem; }
    ul.clean { margin: 0; padding-left: 18px; font-size: 0.88rem; }
    ul.clean li { margin-bottom: 5px; }
    .issue-card {
      border: 1px solid #e2e8f0;
      border-left: 4px solid #f59e0b;
      border-radius: 10px;
      padding: 12px 14px;
      margin-bottom: 10px;
      page-break-inside: avoid;
    }
    .issue-card.critical { border-left-color: #dc2626; }
    .issue-card.high { border-left-color: #d97706; }
    .issue-card.medium { border-left-color: #0284c7; }
    .sev {
      display: inline-block;
      font-size: 0.7rem;
      font-weight: 700;
      text-transform: uppercase;
      padding: 2px 7px;
      border-radius: 5px;
      background: #e2e8f0;
      margin-right: 6px;
    }
    .critical .sev { background: #fee2e2; color: #b91c1c; }
    .high .sev { background: #fef3c7; color: #b45309; }
    .medium .sev { background: #e0f2fe; color: #0369a1; }
    table { width: 100%; border-collapse: collapse; font-size: 0.86rem; margin-top: 8px; }
    th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
    th { background: #f8fafc; font-size: 0.76rem; text-transform: uppercase; color: #475569; }
    pre {
      background: #0f172a;
      color: #e2e8f0;
      padding: 14px;
      border-radius: 10px;
      overflow-x: auto;
      font-size: 0.78rem;
      line-height: 1.45;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .partner-footer {
      margin-top: 26px;
      padding: 16px 18px;
      border-radius: 12px;
      background: #f1f5f9;
      border: 1px solid #cbd5e1;
      font-size: 0.88rem;
    }
    .disclaimer {
      margin-top: 18px;
      font-size: 0.76rem;
      color: #64748b;
      border-top: 1px dashed #cbd5e1;
      padding-top: 10px;
    }
    @media print {
      body { background: #fff; padding: 0; }
      .print-bar { display: none !important; }
      .sheet { border: none; box-shadow: none; padding: 12px; max-width: 100%; }
    }
    @media (max-width: 680px) {
      .cat-grid, .two-col { grid-template-columns: 1fr; }
      .header { flex-direction: column; }
    }
  `;
}

function buildPartnerBlockHtml(partner: PartnerFooter | undefined, lang: AppLang): string {
  const hasPartner = Boolean(partner?.name?.trim() || partner?.email?.trim() || partner?.phone?.trim());
  if (!hasPartner) return "";
  const heading = lang === "de" ? "Hilfe bei der Umsetzung gewünscht?" : "Need help fixing these items?";
  const prep = lang === "de" ? "Erstellt von" : "Prepared by";
  const phoneLabel = lang === "de" ? "Telefon" : "Phone";
  return `
    <div class="partner-footer">
      <strong>${heading}</strong><br />
      ${partner?.name ? `${prep}: <strong>${esc(partner.name)}</strong><br />` : ""}
      ${partner?.email ? `E-Mail: ${esc(partner.email)}` : ""}
      ${partner?.email && partner?.phone ? " · " : ""}
      ${partner?.phone ? `${phoneLabel}: ${esc(partner.phone)}` : ""}
    </div>
  `;
}

function buildPartnerBlockMd(partner: PartnerFooter | undefined, lang: AppLang): string {
  const hasPartner = Boolean(partner?.name?.trim() || partner?.email?.trim() || partner?.phone?.trim());
  if (!hasPartner) return "";
  const parts = [
    partner?.name ? `**${lang === "de" ? "Erstellt von" : "Prepared by"}:** ${partner.name}` : null,
    partner?.email ? `**E-Mail:** ${partner.email}` : null,
    partner?.phone ? `**${lang === "de" ? "Telefon" : "Phone"}:** ${partner.phone}` : null,
  ].filter(Boolean);
  return `\n---\n### ${lang === "de" ? "Kontakt / Partner" : "Contact / Partner"}\n${parts.join(" | ")}\n`;
}

export function buildDualReports(
  crawl: CrawlResult,
  maps: MapsListing,
  audit: AuditResult,
  fixes: FixBundle,
  partner?: PartnerFooter,
  lang: AppLang = "de"
): DualReports {
  const isDe = lang === "de";
  const businessTitle = maps.name || audit.extractedNap.name || crawl.inputLabel || crawl.rootUrl;
  const displayUrl =
    crawl.researchMode === "no-website"
      ? lang === "de" ? "keine Website gefunden" : "no website found"
      : crawl.rootUrl;
  const dateStr = new Date().toLocaleDateString(isDe ? "de-AT" : "en-GB", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  const wsLabel = isDe ? "Website-Zusammenfassung" : "Website Summary";
  const websiteSummaryHtml = fixes.websiteSummary
    ? `
    <div class="summary-box website-summary" style="border-left:4px solid #0ea5e9;">
      <strong>${esc(wsLabel)}:</strong> ${esc(fixes.websiteSummary)}
    </div>`
    : "";
  const websiteSummaryMd = fixes.websiteSummary ? `## ${wsLabel}\n${fixes.websiteSummary}\n\n` : "";

  const contacts = audit.contacts;
  const contactTitle = isDe ? "Ansprechpartner & Kontakt" : "Contact & Owner";
  const contactLinesHtml: string[] = [];
  if (contacts?.companyOrOwner) contactLinesHtml.push(`<div><strong>${isDe ? "Firma / Inhaber" : "Company / Owner"}:</strong> ${esc(contacts.companyOrOwner)}</div>`);
  if (contacts?.emails?.length) contactLinesHtml.push(`<div><strong>E-Mail:</strong> ${contacts.emails.map((e) => `<a href="mailto:${esc(e.value)}">${esc(e.value)}</a> (${esc(e.source)})`).join(", ")}</div>`);
  if (contacts?.phones?.length) contactLinesHtml.push(`<div><strong>${isDe ? "Telefon" : "Phone"}:</strong> ${contacts.phones.map((p) => `<a href="tel:${esc(p.value)}">${esc(p.value)}</a> (${esc(p.source)})`).join(", ")}</div>`);
  if (contacts?.address) contactLinesHtml.push(`<div><strong>${isDe ? "Adresse" : "Address"}:</strong> ${esc(contacts.address)}</div>`);
  const contactCardHtml = contactLinesHtml.length
    ? `<div class="section"><h2>${contactTitle}</h2><div class="summary-box" style="display:grid;gap:4px;">${contactLinesHtml.join("")}</div></div>`
    : "";
  const contactCardMd = contactLinesHtml.length
    ? `## ${contactTitle}\n` +
      [
        contacts?.companyOrOwner ? `- ${isDe ? "Firma / Inhaber" : "Company / Owner"}: ${contacts.companyOrOwner}` : "",
        contacts?.emails?.length ? `- E-Mail: ${contacts.emails.map((e) => `${e.value} (${e.source})`).join(", ")}` : "",
        contacts?.phones?.length ? `- ${isDe ? "Telefon" : "Phone"}: ${contacts.phones.map((p) => `${p.value} (${p.source})`).join(", ")}` : "",
        contacts?.address ? `- ${isDe ? "Adresse" : "Address"}: ${contacts.address}` : "",
      ].filter(Boolean).join("\n") + "\n\n"
    : "";

  const breakdownHtml = audit.scoreBreakdown?.length
    ? `<div class="section"><h2>${isDe ? "Score-Aufschlüsselung & Website-Typ" : "Score Breakdown & Site Profile"}</h2>` +
      (audit.siteProfile ? `<p class="muted" style="margin-bottom:8px;"><strong>${esc(audit.siteProfile.siteTypeLabel)}</strong> (${isDe ? "Risiko" : "Risk"}: ${esc(audit.siteProfile.riskLevel)}) — ${esc(audit.siteProfile.agentDecision)}</p>` : "") +
      `<table><thead><tr><th>${isDe ? "Kategorie" : "Category"}</th><th>${isDe ? "Gewicht" : "Weight"}</th><th>${isDe ? "Rohpunkte" : "Raw"}</th><th>${isDe ? "Beitrag" : "Contribution"}</th></tr></thead><tbody>` +
      audit.scoreBreakdown.map((b) => `<tr><td>${esc(b.label)}</td><td>${b.weightPercent}%</td><td>${b.status === "not_applicable" ? "—" : b.rawScore + "/100"}</td><td>${b.status === "not_applicable" ? (isDe ? "nicht relevant" : "n/a") : "+" + b.weightedContribution + " Pkt."}</td></tr>`).join("") +
      `</tbody></table></div>`
    : "";

  const allPassed = audit.categories.flatMap((c) => c.passedChecks).slice(0, 8);
  const topCosting = audit.issues.slice(0, 6);

  // =========================================================================
  // 1. OWNER REPORT (Inhaber-Bericht)
  // =========================================================================
  const t = isDe
    ? {
        ownerBar: "Inhaber-Bericht (leicht verständlich)",
        printBtn: "Drucken / Als PDF speichern",
        ownerTag: "SiteRadar · Website-Gesundheitsbericht für Inhaber",
        checkedOn: "Geprüft am",
        grade: "Note",
        inPlain: "Kurz & verständlich:",
        scoresHeading: "Ihre 4 Website-Bewertungen",
        workingHeading: "Was bereits gut funktioniert",
        costingHeading: "Was Sie aktuell Kunden kostet",
        noCosting: "Keine großen Kunden-Blocker gefunden!",
        matchHeading: "Unternehmensdaten-Abgleich (Google Maps vs. Website)",
        colDetail: "Angabe",
        colMaps: "Auf Google Maps",
        colSite: "Auf Ihrer Website",
        colStatus: "Status",
        actionHeading: "Das sollten Sie zuerst umsetzen",
        allGood: "Alles sieht sehr gut aus! Halten Sie Öffnungszeiten und Kontaktdaten aktuell.",
        techBar: "Techniker-Bericht (Entwickler-Übergabe)",
        techTag: "SiteRadar · Techniker- & Agentur-Bericht",
        techSec1: "1. Geprüfte Seiten & HTTP-Daten",
        techSec2: "2. Gewichtete Kategorie-Werte",
        techSec3: "3. Google Maps vs. Website NAP-Abgleich",
        techSec4: "4. Technische Befunde",
        techSec5: "5. DACH Impressum- & Datenschutz-Checkliste",
        techSec6: "6. Fertige Code-Bausteine zum Einfügen",
      }
    : {
        ownerBar: "Business Owner Report (Non-IT Friendly)",
        printBtn: "Print / Save as PDF",
        ownerTag: "SiteRadar · Owner Website Health Report",
        checkedOn: "Checked on",
        grade: "Grade",
        inPlain: "In plain words:",
        scoresHeading: "Your 4 Website Health Scores",
        workingHeading: "What's Working Well",
        costingHeading: "What's Costing You Customers Right Now",
        noCosting: "No major customer-blocking issues found!",
        matchHeading: "Business Info Match (Google Maps vs. Your Website)",
        colDetail: "Detail",
        colMaps: "On Google Maps",
        colSite: "On Your Website",
        colStatus: "Status",
        actionHeading: "Do This First — Prioritized Action List",
        allGood: "Everything looks healthy! Keep your opening hours and contact details updated.",
        techBar: "Technician / Developer Handoff Report",
        techTag: "SiteRadar · Technician Handoff Report",
        techSec1: "1. Crawled Pages & HTTP Telemetry",
        techSec2: "2. Weighted Category Scores",
        techSec3: "3. Google Maps vs. Website NAP Diff",
        techSec4: "4. Technical Findings",
        techSec5: "5. DACH Legal / Impressum Technical Checklist",
        techSec6: "6. Copy-Ready Code Patches",
      };

  const ownerHtml = `<!DOCTYPE html>
<html lang="${lang}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>SiteRadar ${esc(t.ownerBar)} — ${esc(businessTitle)}</title>
  <style>${buildPrintStyles()}</style>
</head>
<body>
  <div class="print-bar">
    <span style="font-size:0.86rem;color:#475569;"><strong>SiteRadar</strong> · ${esc(t.ownerBar)}</span>
    <button class="print-btn" onclick="window.print()">${esc(t.printBtn)}</button>
  </div>
  <article class="sheet">
    <header class="header">
      <div>
        <span class="brand-tag">${esc(t.ownerTag)}</span>
        <h1>${esc(businessTitle)}</h1>
        <p class="meta">Website: ${esc(displayUrl)} · ${esc(t.checkedOn)} ${esc(dateStr)}</p>
      </div>
      <div class="score-box">
        <div class="score-big" style="color:${scoreColor(audit.overallScore)}">${audit.overallScore}/100</div>
        <div class="score-sub">${esc(t.grade)} ${esc(audit.grade)}</div>
      </div>
    </header>
${websiteSummaryHtml}
    <div class="summary-box">
      <strong>${esc(t.inPlain)}</strong> ${esc(fixes.executiveSummary)}
    </div>

    <h2>${esc(t.scoresHeading)}</h2>
    <div class="cat-grid">
      ${audit.categories
        .map(
          (c) => `
        <div class="cat-card">
          <div class="cat-head">
            <span>${esc(c.label)}</span>
            <span style="color:${scoreColor(c.score)}">${c.score}/100</span>
          </div>
          <div class="bar"><div class="bar-in" style="width:${c.score}%;background:${scoreColor(c.score)}"></div></div>
          <p class="meta" style="margin-top:6px;">${esc(c.summary)}</p>
        </div>`
        )
        .join("")}
    </div>

    <div class="two-col">
      <div class="good-box">
        <h3>${esc(t.workingHeading)}</h3>
        <ul class="clean">
          ${allPassed.length ? allPassed.map((p) => `<li>${esc(p)}</li>`).join("") : `<li>Website online.</li>`}
        </ul>
      </div>
      <div class="bad-box">
        <h3>${esc(t.costingHeading)}</h3>
        <ul class="clean">
          ${topCosting.length ? topCosting.map((i) => `<li><strong>${esc(i.ownerTitle)}</strong></li>`).join("") : `<li>${esc(t.noCosting)}</li>`}
        </ul>
      </div>
    </div>

    <h2>${esc(t.matchHeading)}</h2>
    <table>
      <thead>
        <tr><th>${esc(t.colDetail)}</th><th>${esc(t.colMaps)}</th><th>${esc(t.colSite)}</th><th>${esc(t.colStatus)}</th></tr>
      </thead>
      <tbody>
        ${audit.napDiff
          .map(
            (r) => `
          <tr>
            <td><strong>${esc(r.field)}</strong></td>
            <td>${esc(r.mapsValue || "—")}</td>
            <td>${esc(r.websiteValue || "—")}</td>
            <td>${esc(r.status.replace(/_/g, " "))}</td>
          </tr>`
          )
          .join("")}
      </tbody>
    </table>

${audit.securityAdvisories.length ? `
    <h2>${isDe ? "Sicherheits- &amp; Update-Hinweise (passiv geprüft)" : "Security &amp; Update Advisories (Passive Check)"}</h2>
    ${audit.securityAdvisories.map((s) => `
      <div class="issue-card ${esc(s.severity)}">
        <div><span class="sev">${esc(s.severity)}</span><strong>${esc(s.component)} ${esc(s.version)}</strong></div>
        <p style="margin:6px 0 0;font-size:0.88rem;color:#334155;">${esc(s.ownerSummary)} ${esc(s.recommendation)}</p>
      </div>`).join("")}
    ` : ""}
    <h2>${esc(t.actionHeading)}</h2>
    ${audit.issues.length === 0
      ? `<p>${esc(t.allGood)}</p>`
      : audit.issues
          .map(
            (i, idx) => `
        <div class="issue-card ${esc(i.severity)}">
          <div><span class="sev">${idx + 1}. ${esc(i.severity)}</span><strong>${esc(i.ownerTitle)}</strong></div>
          <p style="margin:6px 0 0;font-size:0.88rem;color:#334155;">${esc(i.ownerExplanation)}</p>
        </div>`
          )
          .join("")}

    ${buildPartnerBlockHtml(partner, lang)}
    <p class="disclaimer">${esc(audit.dachDisclaimer)}</p>
  </article>
</body>
</html>`;

  const ownerMarkdown = `# SiteRadar — ${t.ownerBar}

- **${isDe ? "Betrieb" : "Business"}:** ${businessTitle}
- **Website:** ${displayUrl}
- **${isDe ? "Datum" : "Date"}:** ${dateStr}
- **${isDe ? "Gesamtbewertung" : "Overall Health Score"}:** **${audit.overallScore}/100 (${t.grade} ${audit.grade})**

${websiteSummaryMd}## ${isDe ? "Zusammenfassung" : "Summary"}
${fixes.executiveSummary}

## ${t.scoresHeading}
${audit.categories.map((c) => `- **${c.label}:** ${c.score}/100 — ${c.summary}`).join("\n")}

## ${t.workingHeading}
${allPassed.map((p) => `- ✓ ${p}`).join("\n") || "- Website online."}

## ${t.actionHeading}
${audit.issues.map((i, idx) => `${idx + 1}. **[${i.severity.toUpperCase()}] ${i.ownerTitle}**\n   ${i.ownerExplanation}`).join("\n") || "- " + t.allGood}

${audit.securityAdvisories.length ? `## ${isDe ? "Sicherheits- & Update-Hinweise" : "Security & Update Advisories"}\n${audit.securityAdvisories.map((s) => `- **[${s.severity.toUpperCase()}] ${s.component} ${s.version}:** ${s.ownerSummary} ${s.recommendation}`).join("\n")}\n\n` : ""}## ${t.matchHeading}
| ${t.colDetail} | ${t.colMaps} | ${t.colSite} | ${t.colStatus} |
|---|---|---|---|
${audit.napDiff.map((r) => `| ${r.field} | ${r.mapsValue || "—"} | ${r.websiteValue || "—"} | ${r.status.replace(/_/g, " ")} |`).join("\n")}
${buildPartnerBlockMd(partner, lang)}
> ${audit.dachDisclaimer}
`;

  // =========================================================================
  // 2. TECHNICIAN REPORT (Techniker-Bericht)
  // =========================================================================
  const technicianHtml = `<!DOCTYPE html>
<html lang="${lang}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>SiteRadar ${esc(t.techBar)} — ${esc(businessTitle)}</title>
  <style>${buildPrintStyles()}</style>
</head>
<body>
  <div class="print-bar">
    <span style="font-size:0.86rem;color:#475569;"><strong>SiteRadar</strong> · ${esc(t.techBar)}</span>
    <button class="print-btn" onclick="window.print()">${esc(t.printBtn)}</button>
  </div>
  <article class="sheet">
    <header class="header">
      <div>
        <span class="brand-tag">${esc(t.techTag)}</span>
        <h1>${esc(businessTitle)}</h1>
        <p class="meta">URL: ${esc(displayUrl)} · Provider: ${esc(crawl.provider)} · Pages: ${crawl.pages.length} · ${esc(dateStr)}</p>
      </div>
      <div class="score-box">
        <div class="score-big" style="color:${scoreColor(audit.overallScore)}">${audit.overallScore}/100</div>
        <div class="score-sub">${esc(t.grade)} ${esc(audit.grade)}</div>
      </div>
    </header>
${websiteSummaryHtml}

    <h2>${esc(t.techSec1)}</h2>
    <table>
      <thead>
        <tr><th>Role</th><th>URL</th><th>Status</th><th>HTML Size</th><th>Fetch Time</th></tr>
      </thead>
      <tbody>
        ${crawl.pages
          .map(
            (p) => `
          <tr>
            <td><strong>${esc(p.role)}</strong></td>
            <td>${esc(p.url)}</td>
            <td>${p.statusCode}</td>
            <td>${Math.round(p.htmlBytes / 1024)} KB</td>
            <td>${p.fetchTimeMs} ms</td>
          </tr>`
          )
          .join("")}
      </tbody>
    </table>

    <h2>${esc(t.techSec2)}</h2>
    <table>
      <thead>
        <tr><th>Category</th><th>Weight</th><th>Score</th><th>Passed Signals</th></tr>
      </thead>
      <tbody>
        ${audit.categories
          .map(
            (c) => `
          <tr>
            <td><strong>${esc(c.label)}</strong></td>
            <td>${c.weight}%</td>
            <td><strong style="color:${scoreColor(c.score)}">${c.score}/100</strong></td>
            <td>${esc(c.passedChecks.join("; ") || "—")}</td>
          </tr>`
          )
          .join("")}
      </tbody>
    </table>

    <h2>${esc(t.techSec3)}</h2>
    <p class="meta">Source: ${esc(maps.status)} (${esc(maps.provider)}) · Query: ${esc(maps.query)}</p>
    <table>
      <thead>
        <tr><th>Field</th><th>Google Maps</th><th>Website</th><th>Status</th><th>Detail</th></tr>
      </thead>
      <tbody>
        ${audit.napDiff
          .map(
            (r) => `
          <tr>
            <td><strong>${esc(r.field)}</strong></td>
            <td>${esc(r.mapsValue || "—")}</td>
            <td>${esc(r.websiteValue || "—")}</td>
            <td>${esc(r.status)}</td>
            <td>${esc(r.detail)}</td>
          </tr>`
          )
          .join("")}
      </tbody>
    </table>

    <h2>${esc(t.techSec4)} (${audit.issues.length})</h2>
    ${audit.issues
      .map(
        (i) => `
      <div class="issue-card ${esc(i.severity)}">
        <div><span class="sev">${esc(i.severity)}</span><strong>[${esc(i.category.toUpperCase())}] ${esc(isDe ? i.ownerTitle : i.title)}</strong></div>
        <p style="margin:5px 0 2px;font-size:0.86rem;">${esc(i.explanation)}</p>
        <p style="margin:0;font-size:0.8rem;color:#475569;"><strong>Impact:</strong> ${esc(i.impact)}${i.evidence ? ` · <strong>Evidence:</strong> ${esc(i.evidence)}` : ""}</p>
      </div>`
      )
      .join("")}

${audit.securityAdvisories.length ? `
    <h2>${isDe ? "4b. Passive Software- &amp; CVE-Hinweise (OSV.dev)" : "4b. Passive Software &amp; Known-CVE Advisories (OSV.dev)"}</h2>
    <table>
      <thead><tr><th>Component</th><th>Version</th><th>Severity</th><th>CVE / OSV IDs</th><th>Recommendation</th></tr></thead>
      <tbody>
        ${audit.securityAdvisories.map((s) => `
          <tr>
            <td><strong>${esc(s.component)}</strong></td>
            <td>${esc(s.version)}</td>
            <td>${esc(s.severity.toUpperCase())}</td>
            <td>${s.cveIds.length ? esc(s.cveIds.join(", ")) : "EOL / Outdated"}${s.advisoryUrl ? ` (<a href="${esc(s.advisoryUrl)}">Advisory</a>)` : ""}</td>
            <td>${esc(s.recommendation)}</td>
          </tr>`).join("")}
      </tbody>
    </table>
    ` : ""}
    <h2>${esc(t.techSec5)}</h2>
    <table>
      <thead><tr><th>Check</th><th>Status</th><th>Detail</th></tr></thead>
      <tbody>
        ${fixes.dachChecklist
          .map(
            (d) => `
          <tr>
            <td><strong>${esc(d.item)}</strong></td>
            <td>${esc(d.status.toUpperCase())}</td>
            <td>${esc(d.detail)}</td>
          </tr>`
          )
          .join("")}
      </tbody>
    </table>

    <h2>${esc(t.techSec6)}</h2>
    <h3>A. &lt;head&gt; Local SEO &amp; Open Graph</h3>
    <pre>${esc(fixes.headSeoSnippet)}</pre>

    <h3>B. Reconciled LocalBusiness JSON-LD</h3>
    <pre>${esc(fixes.localBusinessJsonLd)}</pre>

    <h3>C. Mobile Click-to-Call (tel:) &amp; NAP HTML Block</h3>
    <pre>${esc(fixes.contactCtaHtml)}</pre>

    ${buildPartnerBlockHtml(partner, lang)}
    <p class="disclaimer">${esc(audit.dachDisclaimer)}</p>
  </article>
</body>
</html>`;

  const technicianMarkdown = websiteSummaryMd + fixes.markdownReport + buildPartnerBlockMd(partner, lang);

  return {
    ownerHtml,
    ownerMarkdown,
    technicianHtml,
    technicianMarkdown,
  };
}
