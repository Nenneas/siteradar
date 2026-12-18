import {
  applyIssuePointDeductions,
  classifySiteProfile,
  computeAdaptiveBreakdown,
  deriveDynamicCriteria,
  extractContacts,
} from "./siteContext";
import {
  AppLang,
  AuditIssue,
  AuditResult,
  CategoryScore,
  CrawlResult,
  CrawledPage,
  ExtractedNap,
  MapsListing,
  NapDiffRow,
} from "./types";

const DACH_DISCLAIMER =
  "Automated website & DACH compliance signal check — not formal legal advice (keine Rechtsberatung). Please confirm Impressum (§ 5 ECG / § 25 MedienG / § 5 DDG) and privacy wording with a legal advisor.";

function normalizePhoneDigits(phone: string): string {
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("0043")) digits = "43" + digits.slice(4);
  else if (digits.startsWith("0049")) digits = "49" + digits.slice(4);
  else if (digits.startsWith("0041")) digits = "41" + digits.slice(4);
  else if (digits.startsWith("0") && digits.length >= 8) digits = "43" + digits.slice(1);
  return digits;
}

function normalizeHost(url: string): string {
  try {
    return new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname
      .replace(/^www\./i, "")
      .toLowerCase();
  } catch {
    return url.trim().toLowerCase();
  }
}

function normalizeText(str: string): string {
  return str
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/str\./g, "strasse")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenOverlap(a: string, b: string): number {
  const ta = new Set(normalizeText(a).split(" ").filter((t) => t.length >= 2));
  const tb = new Set(normalizeText(b).split(" ").filter((t) => t.length >= 2));
  if (!ta.size || !tb.size) return 0;
  let hits = 0;
  for (const t of ta) {
    if (tb.has(t)) hits++;
  }
  return hits / Math.min(ta.size, tb.size);
}

function clamp(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

function computeGrade(score: number): "A" | "B" | "C" | "D" | "F" {
  if (score >= 88) return "A";
  if (score >= 75) return "B";
  if (score >= 60) return "C";
  if (score >= 45) return "D";
  return "F";
}

function hasLocalBusinessSchema(pages: CrawledPage[]): boolean {
  const localTypes = [
    "localbusiness",
    "restaurant",
    "cafeorcoffeeshop",
    "bakery",
    "store",
    "hairsalon",
    "dentist",
    "physician",
    "barorpub",
    "hotel",
    "professionalservice",
    "autorepair",
    "healthandbeautybusiness",
    "foodestablishment",
  ];

  const checkObj = (obj: unknown): boolean => {
    if (!obj || typeof obj !== "object") return false;
    if (Array.isArray(obj)) return obj.some(checkObj);
    const rec = obj as Record<string, unknown>;
    const t = rec["@type"];
    if (typeof t === "string" && localTypes.includes(t.toLowerCase())) return true;
    if (Array.isArray(t) && t.some((x) => typeof x === "string" && localTypes.includes(x.toLowerCase()))) return true;
    if (rec["@graph"]) return checkObj(rec["@graph"]);
    return false;
  };

  return pages.some((p) => p.jsonLd.some(checkObj));
}

function extractSiteNap(pages: CrawledPage[]): ExtractedNap {
  const home = pages[0];
  const allText = pages.map((p) => p.fullText).join(" \n ");
  const allPhones = pages.flatMap((p) => [...p.telLinks, ...p.phonesFound]);
  const allEmails = pages.flatMap((p) => [...p.mailtoLinks, ...p.emailsFound]);
  const allAddresses = pages.flatMap((p) => p.addressesFound);
  const allHours = pages.flatMap((p) => p.hoursFound);

  const uidMatch = allText.match(/\b(?:ATU\s?\d{8}|DE\s?\d{9}|CHE-\d{3}\.\d{3}\.\d{3})\b/i);
  const fbMatch = allText.match(/\b(?:FN\s?\d{4,7}[a-z]?|HRB\s?\d{3,7}|HRA\s?\d{3,7})\b/i);

  const rawName = home?.ogTags["og:site_name"] || home?.title.split(/[|–—-]/)[0]?.trim() || home?.h1s[0] || null;

  return {
    name: rawName || null,
    address: allAddresses[0] || null,
    phone: allPhones[0] || null,
    email: allEmails[0] || null,
    hours: allHours[0] || null,
    uidNumber: uidMatch ? uidMatch[0].replace(/\s+/g, "") : null,
    firmenbuch: fbMatch ? fbMatch[0] : null,
  };
}


const DE_DISCLAIMER =
  "Automatisierter Website- & DACH-Signalcheck — keine formale Rechtsberatung. Bitte Impressum (§ 5 ECG / § 25 MedienG / § 5 DDG) und Datenschutztexte im Zweifel juristisch prüfen lassen.";

const DE_OWNER_MAP: Record<string, { title: string; explanation: string }> = {
  "dach-impressum-unreachable": {
    title: "Ihr Impressum-Link funktioniert nicht richtig",
    explanation: "Auf der Startseite gibt es einen Impressum-Link, aber die Seite konnte nicht sauber geladen werden. In Österreich und Deutschland ist ein erreichbares Impressum Pflicht.",
  },
  "dach-no-impressum": {
    title: "Kein Impressum auf der Website gefunden",
    explanation: "Wir konnten kein Impressum finden. Jede geschäftliche Website in Österreich und Deutschland muss klar zeigen, wer hinter dem Betrieb steht.",
  },
  "dach-privacy-unreachable": {
    title: "Ihre Datenschutz-Seite konnte nicht geladen werden",
    explanation: "Ein Datenschutz-Link ist vorhanden, aber die Zielseite hat nicht reagiert. Laut DSGVO muss die Datenschutzerklärung jederzeit abrufbar sein.",
  },
  "dach-no-privacy": {
    title: "Datenschutzerklärung (DSGVO) fehlt",
    explanation: "Es wurde keine Datenschutz-Seite gefunden. Jede gewerbliche Website in der EU benötigt eine klar verlinkte Datenschutzerklärung.",
  },
  "dach-missing-address": {
    title: "Ihre Straßenadresse ist auf der Website nicht klar sichtbar",
    explanation: "Kunden und Google konnten keine eindeutige Adresse mit Postleitzahl auf Ihrer Website erkennen.",
  },
  "dach-missing-contact": {
    title: "Telefonnummer oder E-Mail fehlt auf den Hauptseiten",
    explanation: "Besucher finden auf Anhieb keine direkte Kontaktmöglichkeit (Telefon oder E-Mail) — das kostet Anfragen.",
  },
  "dach-missing-legal-ids": {
    title: "Firmendaten (UID/ATU, Firmenbuch oder Inhaber) nicht gefunden",
    explanation: "Im Impressum sollten Rechtsform, Inhaber/Medieninhaber und — falls vorhanden — UID-Nummer (ATU…) oder Firmenbuchnummer stehen.",
  },
  "dach-google-fonts": {
    title: "Schriftarten werden direkt von Google geladen (Datenschutz-Risiko)",
    explanation: "Ihre Website lädt Google Fonts extern. Das führt im DACH-Raum oft zu Datenschutz-Hinweisen — lokal gespeicherte Schriften lösen das Problem dauerhaft.",
  },
  "dach-third-party-trackers": {
    title: "Externe Analyse- oder Werbe-Tracker erkannt",
    explanation: "Auf der Website laufen Tracking-Skripte. Stellen Sie sicher, dass Ihr Cookie-Banner vorab um Zustimmung fragt.",
  },
  "maps-name-mismatch": {
    title: "Firmenname weicht zwischen Google Maps und Website ab",
    explanation: "Auf Google Maps steht ein anderer Name als auf Ihrer Website. Ein einheitlicher Name stärkt das Vertrauen bei Google.",
  },
  "maps-address-mismatch": {
    title: "Adresse stimmt nicht mit Google Maps überein",
    explanation: "Die Adresse auf Ihrer Website unterscheidet sich von Ihrem Google-Maps-Eintrag. Kunden könnten an die falsche Adresse fahren.",
  },
  "maps-address-missing-site": {
    title: "Ihre Google-Maps-Adresse fehlt auf der Website",
    explanation: "Auf Google Maps ist eine Adresse eingetragen, auf Ihrer Website wurde sie jedoch nicht gefunden.",
  },
  "maps-phone-mismatch": {
    title: "Unterschiedliche Telefonnummern auf Google Maps und Website",
    explanation: "Google Maps zeigt eine andere Telefonnummer als Ihre Website — potenzielle Kunden rufen eventuell eine alte Nummer an.",
  },
  "maps-phone-missing-site": {
    title: "Ihre Telefonnummer fehlt auf der Website",
    explanation: "Auf Google Maps steht Ihre Telefonnummer, aber auf der Website wurde sie nicht gefunden.",
  },
  "maps-hours-missing-site": {
    title: "Öffnungszeiten fehlen auf Ihrer Website",
    explanation: "Kunden sehen auf Ihrer Website nicht sofort, wann Sie geöffnet haben — obwohl Öffnungszeiten im Brancheneintrag stehen.",
  },
  "maps-website-mismatch": {
    title: "Google Maps verlinkt auf eine andere Web-Adresse",
    explanation: "Der Website-Button auf Google Maps führt zu einer anderen Domain als der geprüften Website.",
  },
  "seo-missing-title": {
    title: "Ihre Website hat keinen Google-Seitentitel",
    explanation: "Ohne klaren Titel weiß Google nicht, was Ihr Betrieb anbietet und in welchem Ort Sie tätig sind.",
  },
  "seo-title-length": {
    title: "Google-Seitentitel ist zu kurz oder zu lang",
    explanation: "Ein prägnanter Titel mit Hauptleistung und Ort/PLZ sorgt für deutlich mehr Klicks aus Ihrer Region.",
  },
  "seo-missing-meta-desc": {
    title: "Kurze Beschreibung für Google-Suchergebnisse fehlt",
    explanation: "Wenn Kunden Sie auf Google sehen, fehlt ein einladender 2-Zeiler, der erklärt, warum sie bei Ihnen klicken sollten.",
  },
  "seo-meta-desc-length": {
    title: "Google-Beschreibungstext ist nicht optimal lang",
    explanation: "Mit 110–155 Zeichen inkl. Ort und Leistung klicken spürbar mehr lokale Suchende auf Ihre Website.",
  },
  "seo-missing-h1": {
    title: "Klare Hauptüberschrift auf der Startseite fehlt",
    explanation: "Besucher und Google erkennen ohne Hauptüberschrift schlechter, was Ihr Betrieb genau anbietet.",
  },
  "seo-multiple-h1": {
    title: "Mehrere Hauptüberschriften auf der Startseite",
    explanation: "Eine einzige klare Hauptüberschrift macht Ihre Startseite für Kunden und Google viel übersichtlicher.",
  },
  "seo-missing-canonical": {
    title: "Bevorzugte Web-Adresse für Google nicht hinterlegt",
    explanation: "Ein kurzer Hinweis im Kopfbereich verhindert, dass Google doppelte Versionen Ihrer Seite (mit/ohne www) trennt.",
  },
  "seo-missing-localbusiness-jsonld": {
    title: "Google- & KI-Visitenkarte fehlt (LocalBusiness-Daten)",
    explanation: "Ihrer Website fehlt die strukturierte Visitenkarte, über die Google und KI-Assistenten (Grok, ChatGPT) Ihre Adresse, Telefonnummer und Öffnungszeiten auslesen.",
  },
  "seo-missing-tel-cta": {
    title: "Handy-Besucher können Ihre Nummer nicht per Tippen anrufen",
    explanation: "Über 65 % der lokalen Kunden suchen am Smartphone. Ohne klickbaren Anruf-Button springen viele ab, statt die Nummer abzutippen.",
  },
  "seo-missing-viewport": {
    title: "Website ist nicht richtig für Smartphones eingerichtet",
    explanation: "Auf Handys wird die Seite möglicherweise winzig oder abgeschnitten dargestellt — Besucher verlassen die Seite sofort.",
  },
  "seo-missing-og": {
    title: "Keine schöne Vorschau beim Teilen auf WhatsApp & Social Media",
    explanation: "Wenn Kunden Ihren Link per WhatsApp weiterleiten, fehlen Titel und Beschreibung für eine saubere Vorschaukarte.",
  },
  "a11y-missing-lang": {
    title: "Website-Sprache ist im Code nicht festgelegt",
    explanation: "Die Angabe der Sprache (z. B. de-AT) hilft Browsern, Vorleseprogrammen und Übersetzern.",
  },
  "a11y-missing-alt": {
    title: "Vielen Website-Fotos fehlt eine kurze Bildbeschreibung",
    explanation: "Bildbeschreibungen helfen sehbehinderten Besuchern und lassen Ihre Fotos in der lokalen Google-Bildersuche erscheinen.",
  },
  "a11y-unlabeled-inputs": {
    title: "Kontaktformular-Felder sind nicht sauber beschriftet",
    explanation: "Ohne saubere Beschriftung funktioniert das automatische Ausfüllen am Smartphone schlechter.",
  },
  "a11y-empty-links": {
    title: "Leere oder tote Links/Buttons gefunden",
    explanation: "Einige Links auf Ihrer Website führen ins Leere, was Besucher am Handy verwirrt.",
  },
  "perf-large-html": {
    title: "Startseite ist recht groß und lädt am Handy langsamer",
    explanation: "Langsame Seiten verlieren ungeduldige lokale Besucher, noch bevor Ihr Angebot sichtbar ist.",
  },
  "perf-render-blocking": {
    title: "Skripte verzögern den Seitenaufbau",
    explanation: "Eine kleine Anpassung durch Ihren Web-Betreuer lässt die Seite am Smartphone spürbar schneller erscheinen.",
  },
};

function applyLanguage(result: AuditResult, lang: "de" | "en"): AuditResult {
  if (lang !== "de") return result;

  const catLabelsDe: Record<string, { label: string; summary: string }> = {
    dach: {
      label: "Recht & Vertrauen (Impressum & Datenschutz)",
      summary: "Impressum, Datenschutzerklärung (DSGVO), Firmendaten und Datenschutz-Hygiene.",
    },
    maps: {
      label: "Google Maps Abgleich",
      summary: "Vergleich Ihrer Website-Daten mit dem Branchen- / Google-Maps-Eintrag.",
    },
    seo: {
      label: "Google & KI-Sichtbarkeit",
      summary: "Google-Titel, Beschreibung, KI-Visitenkarte, Handy-Anrufbutton und WhatsApp-Vorschau.",
    },
    a11y: {
      label: "Mobil & Benutzerfreundlichkeit",
      summary: "Bildbeschreibungen, Formulare, saubere Links und mobile Ladegeschwindigkeit.",
    },
  };

  return {
    ...result,
    dachDisclaimer: DE_DISCLAIMER,
    categories: result.categories.map((c) => ({
      ...c,
      label: catLabelsDe[c.key]?.label || c.label,
      summary: catLabelsDe[c.key]?.summary || c.summary,
    })),
    issues: result.issues.map((iss) => {
      const tr = DE_OWNER_MAP[iss.id];
      return tr
        ? { ...iss, ownerTitle: tr.title, ownerExplanation: tr.explanation }
        : iss;
    }),
  };
}

export function runAudit(crawl: CrawlResult, maps: MapsListing, lang: AppLang = "de"): AuditResult {
  const pages = crawl.pages;
  const home = pages[0];
  const allText = pages.map((p) => p.fullText).join(" \n ");
  const issues: AuditIssue[] = [];
  const extractedNap = extractSiteNap(pages);

  // =========================================================================
  // 1. Legal & Trust (Impressum & Privacy) — 30%
  // =========================================================================
  let dachScore = 100;
  const dachPassed: string[] = [];

  const impressumPage = pages.find((p) => p.role === "impressum");
  const datenschutzPage = pages.find((p) => p.role === "datenschutz");
  const hasImpressumLink = home.links.some((l) => /impressum|imprint|offenlegung/i.test(`${l.href} ${l.text}`));
  const hasDatenschutzLink = home.links.some((l) => /datenschutz|privacy|dsgvo|gdpr/i.test(`${l.href} ${l.text}`));

  if (impressumPage && impressumPage.statusCode < 400) {
    dachPassed.push(`Working Impressum page found (${impressumPage.url})`);
  } else if (hasImpressumLink) {
    dachScore -= 18;
    issues.push({
      id: "dach-impressum-unreachable",
      category: "dach",
      severity: "critical",
      title: "Impressum link found, but page could not be verified",
      explanation: "Homepage links to an Impressum, yet the target page returned an error or was unreachable during crawl.",
      impact: "Austrian (§ 5 ECG / § 25 MedienG) and German (§ 5 DDG) sites require an easily accessible, working Impressum.",
      ownerTitle: "Your Impressum link appears broken",
      ownerExplanation: "Visitors can see an Impressum link, but the page itself did not load properly. In Austria and Germany, a working Impressum is legally required.",
    });
  } else {
    dachScore -= 35;
    issues.push({
      id: "dach-no-impressum",
      category: "dach",
      severity: "critical",
      title: "Missing Impressum link on homepage",
      explanation: "No Impressum / legal disclosure link was found on the homepage or standard /impressum path.",
      impact: "High legal warning (Abmahnung) risk in Austria/Germany and lowers customer trust.",
      ownerTitle: "Missing Impressum (Legal Notice)",
      ownerExplanation: "We could not find an Impressum page on your website. Every business website in Austria and Germany must clearly show who runs the business.",
    });
  }

  if (datenschutzPage && datenschutzPage.statusCode < 400) {
    dachPassed.push(`Working Privacy / Datenschutz page found (${datenschutzPage.url})`);
  } else if (hasDatenschutzLink) {
    dachScore -= 14;
    issues.push({
      id: "dach-privacy-unreachable",
      category: "dach",
      severity: "high",
      title: "Privacy / Datenschutz link unreachable",
      explanation: "A Datenschutz link exists, but the destination page could not be fetched cleanly.",
      impact: "GDPR (DSGVO Art. 13) requires an accessible privacy policy on every commercial website.",
      ownerTitle: "Your Privacy Policy page did not load",
      ownerExplanation: "Your site has a Datenschutz link, but the page could not be opened. EU privacy rules require a working privacy notice.",
    });
  } else {
    dachScore -= 25;
    issues.push({
      id: "dach-no-privacy",
      category: "dach",
      severity: "critical",
      title: "Missing Datenschutzerklärung (GDPR privacy notice)",
      explanation: "No Datenschutz / Privacy Policy page was discovered from the homepage or /datenschutz.",
      impact: "Mandatory under EU GDPR / DSGVO for all commercial websites.",
      ownerTitle: "Missing Privacy Policy (Datenschutz)",
      ownerExplanation: "No privacy notice was found on your website. Every commercial website in the EU needs a clear Datenschutz page linked in the footer.",
    });
  }

  const legalScopeText = (impressumPage?.fullText || "") + " " + allText;
  const hasAddress = Boolean(extractedNap.address);
  const hasContactEmailOrPhone = Boolean(extractedNap.email || extractedNap.phone);
  const hasUidOrFb = Boolean(extractedNap.uidNumber || extractedNap.firmenbuch);
  const hasOwnerOrCompany = /\b(?:GmbH|OG|KG|e\.U\.|AG|UG|Einzelunternehmen|Inhaber|Geschäftsführer|Medieninhaber)\b/i.test(
    legalScopeText
  );

  if (hasAddress) dachPassed.push(`Street/postal address shown (${extractedNap.address})`);
  else {
    dachScore -= 12;
    issues.push({
      id: "dach-missing-address",
      category: "dach",
      severity: "high",
      title: "No physical DACH postal address detected",
      explanation: "Could not detect a street address or postal code (e.g. 1020 Wien) across crawled pages.",
      impact: "Required for DACH Impressum and critical for local Google ranking.",
      ownerTitle: "Your street address is missing or hard to find",
      ownerExplanation: "Customers and Google could not clearly read your street address and postal code on your website.",
    });
  }

  if (hasContactEmailOrPhone) {
    dachPassed.push("Direct contact details (email/phone) shown");
  } else {
    dachScore -= 10;
    issues.push({
      id: "dach-missing-contact",
      category: "dach",
      severity: "high",
      title: "Missing direct contact email or phone number",
      explanation: "No email address or phone number was detected on the homepage or Impressum.",
      impact: "§ 5 ECG / § 5 DDG requires rapid electronic contact details, and visitors cannot reach the business.",
      ownerTitle: "Customers can't easily see your phone or email",
      ownerExplanation: "We could not find a clear phone number or email address on your main pages, making it harder for new customers to reach you.",
    });
  }

  if (hasUidOrFb || hasOwnerOrCompany) {
    dachPassed.push(
      [
        extractedNap.uidNumber ? `UID ${extractedNap.uidNumber}` : null,
        extractedNap.firmenbuch ? extractedNap.firmenbuch : null,
        hasOwnerOrCompany ? "Company / owner details found" : null,
      ]
        .filter(Boolean)
        .join(", ")
    );
  } else {
    dachScore -= 8;
    issues.push({
      id: "dach-missing-legal-ids",
      category: "dach",
      severity: "medium",
      title: "No UID/ATU, Firmenbuch (FN), or Medieninhaber disclosure detected",
      explanation: "Common Austrian/German business identifiers (ATU…, FN…, GmbH/e.U./Inhaber) were not found in crawled text.",
      impact: "Commercial SMEs in Austria/Germany should display company form, owner/Medieninhaber, and UID/FN where applicable.",
      ownerTitle: "Business registration details (UID / owner name) not found",
      ownerExplanation: "Your Impressum should clearly list your company name, owner, and UID/ATU or Firmenbuch number where applicable.",
    });
  }

  const anyGoogleFonts = pages.some((p) => p.externalGoogleFonts);
  const trackers = Array.from(new Set(pages.flatMap((p) => p.trackersFound)));

  if (anyGoogleFonts) {
    dachScore -= 8;
    issues.push({
      id: "dach-google-fonts",
      category: "dach",
      severity: "medium",
      title: "External Google Fonts loaded from googleapis.com / gstatic.com",
      explanation: "Remote Google Fonts transmit visitor IP addresses to US servers without prior consent.",
      impact: "Frequent source of GDPR warnings in Austria and Germany — self-host fonts locally to eliminate risk.",
      ownerTitle: "Fonts are loaded from Google servers (privacy risk)",
      ownerExplanation: "Your website loads fonts directly from Google, which has caused privacy warnings in Austria and Germany. Storing fonts on your own server fixes this permanently.",
      evidence: "fonts.googleapis.com / fonts.gstatic.com detected in HTML",
    });
  } else {
    dachPassed.push("No remote Google Fonts privacy risk detected");
  }

  if (trackers.length > 0) {
    dachScore -= 5;
    issues.push({
      id: "dach-third-party-trackers",
      category: "dach",
      severity: "medium",
      title: `Third-party trackers detected (${trackers.join(", ")})`,
      explanation: "Analytics or marketing scripts were found in the HTML source.",
      impact: "Ensure opt-in cookie consent (Consent Management) blocks these scripts before user approval under DSGVO/TKG.",
      ownerTitle: `Tracking tools found (${trackers.join(", ")})`,
      ownerExplanation: "Your website includes analytics or ad tracking. Make sure your cookie banner asks visitors for permission before these tools run.",
      evidence: trackers.join(", "),
    });
  }

  dachScore = clamp(dachScore);

  // =========================================================================
  // 2. Google Maps Match — 25%
  // =========================================================================
  const napDiff: NapDiffRow[] = [];
  const mapsPassed: string[] = [];
  let mapsScore = 100;

  const hasMapsData = maps.status !== "skipped" && Boolean(maps.name || maps.address || maps.phone || maps.hours || maps.website);

  if (!hasMapsData) {
    mapsScore = 65;
    napDiff.push(
      { field: "Name", mapsValue: null, websiteValue: extractedNap.name, status: "unavailable", detail: "Google Maps listing not loaded yet." },
      { field: "Address", mapsValue: null, websiteValue: extractedNap.address, status: "unavailable", detail: "Google Maps listing not loaded yet." },
      { field: "Phone", mapsValue: null, websiteValue: extractedNap.phone, status: "unavailable", detail: "Google Maps listing not loaded yet." },
      { field: "Opening Hours", mapsValue: null, websiteValue: extractedNap.hours, status: "unavailable", detail: "Google Maps listing not loaded yet." },
      { field: "Website", mapsValue: null, websiteValue: home.url, status: "unavailable", detail: "Google Maps listing not loaded yet." }
    );
  } else {
    if (maps.name && extractedNap.name) {
      const overlap = tokenOverlap(maps.name, `${extractedNap.name} ${home.title} ${home.h1s.join(" ")}`);
      if (overlap >= 0.5) {
        napDiff.push({ field: "Name", mapsValue: maps.name, websiteValue: extractedNap.name, status: "match", detail: "Business name matches Google Maps." });
        mapsPassed.push("Business name matches Google Maps");
      } else {
        mapsScore -= 15;
        napDiff.push({ field: "Name", mapsValue: maps.name, websiteValue: extractedNap.name, status: "mismatch", detail: "Website name differs from Google Maps listing." });
        issues.push({
          id: "maps-name-mismatch",
          category: "maps",
          severity: "medium",
          title: "Business name differs between Google Maps and website",
          explanation: `Google Maps lists "${maps.name}", while the site header/title shows "${extractedNap.name}".`,
          impact: "Consistent branding strengthens local pack trust and AI entity resolution.",
          ownerTitle: "Business name doesn't match Google Maps",
          ownerExplanation: `Google Maps shows "${maps.name}", but your website says "${extractedNap.name}". Using the exact same name helps Google trust your business.`,
        });
      }
    } else {
      napDiff.push({
        field: "Name",
        mapsValue: maps.name || null,
        websiteValue: extractedNap.name,
        status: maps.name ? "missing_on_site" : "missing_on_maps",
        detail: maps.name ? "Could not clearly read business name on website." : "No name on Google Maps.",
      });
    }

    if (maps.address && extractedNap.address) {
      const overlap = tokenOverlap(maps.address, allText);
      if (overlap >= 0.5) {
        napDiff.push({ field: "Address", mapsValue: maps.address, websiteValue: extractedNap.address, status: "match", detail: "Street/postal address matches Google Maps." });
        mapsPassed.push("Address matches Google Maps");
      } else {
        mapsScore -= 25;
        napDiff.push({ field: "Address", mapsValue: maps.address, websiteValue: extractedNap.address, status: "mismatch", detail: "Website address differs from Google Maps." });
        issues.push({
          id: "maps-address-mismatch",
          category: "maps",
          severity: "critical",
          title: "Address mismatch between Google Maps and website",
          explanation: `Google Maps shows "${maps.address}", whereas the website shows "${extractedNap.address}".`,
          impact: "Confuses Google Local Search and sends walk-in customers to the wrong door.",
          ownerTitle: "Your address on Google Maps doesn't match your website",
          ownerExplanation: `Google Maps lists "${maps.address}", while your website shows "${extractedNap.address}". Customers may drive to the wrong place or doubt if you're still open.`,
        });
      }
    } else if (maps.address && !extractedNap.address) {
      mapsScore -= 22;
      napDiff.push({ field: "Address", mapsValue: maps.address, websiteValue: null, status: "missing_on_site", detail: "Shown on Google Maps, missing on website." });
      issues.push({
        id: "maps-address-missing-site",
        category: "maps",
        severity: "high",
        title: "Google Maps address missing from website",
        explanation: `Google Maps lists "${maps.address}", but no matching address was found on the website.`,
        impact: "Add the exact Maps address to the footer, Kontakt page, and LocalBusiness JSON-LD.",
        ownerTitle: "Your Google Maps address is missing from your website",
        ownerExplanation: `Google Maps shows "${maps.address}", but visitors can't see this address on your website.`,
      });
    } else {
      napDiff.push({ field: "Address", mapsValue: null, websiteValue: extractedNap.address, status: "missing_on_maps", detail: "No address on Google Maps." });
    }

    const allSitePhones = Array.from(new Set(pages.flatMap((p) => [...p.telLinks, ...p.phonesFound])));
    if (maps.phone) {
      const mapsDigits = normalizePhoneDigits(maps.phone);
      const matchingSitePhone = allSitePhones.find((p) => {
        const d = normalizePhoneDigits(p);
        return d === mapsDigits || d.endsWith(mapsDigits.slice(-7)) || mapsDigits.endsWith(d.slice(-7));
      });
      if (matchingSitePhone) {
        napDiff.push({ field: "Phone", mapsValue: maps.phone, websiteValue: matchingSitePhone, status: "match", detail: "Phone number matches Google Maps." });
        mapsPassed.push("Phone number matches Google Maps");
      } else if (allSitePhones.length > 0) {
        mapsScore -= 25;
        napDiff.push({ field: "Phone", mapsValue: maps.phone, websiteValue: allSitePhones[0], status: "mismatch", detail: "Website phone differs from Google Maps." });
        issues.push({
          id: "maps-phone-mismatch",
          category: "maps",
          severity: "critical",
          title: "Phone number mismatch between Google Maps and website",
          explanation: `Google Maps lists "${maps.phone}", while the website displays "${allSitePhones[0]}".`,
          impact: "Mismatched phone numbers cause missed calls and hurt local SEO consistency.",
          ownerTitle: "Different phone numbers on Google Maps and your website",
          ownerExplanation: `Google Maps shows "${maps.phone}", but your website shows "${allSitePhones[0]}". Customers may call an old or wrong number.`,
        });
      } else {
        mapsScore -= 20;
        napDiff.push({ field: "Phone", mapsValue: maps.phone, websiteValue: null, status: "missing_on_site", detail: "Shown on Google Maps, missing on website." });
        issues.push({
          id: "maps-phone-missing-site",
          category: "maps",
          severity: "high",
          title: "Google Maps phone number missing from website",
          explanation: `Google Maps lists "${maps.phone}", but no phone number was found on the website.`,
          impact: "Mobile visitors expect a 1-tap tel: link matching Google Maps.",
          ownerTitle: "Your phone number is missing from your website",
          ownerExplanation: `Your Google Maps listing has "${maps.phone}", but we didn't find that phone number on your website.`,
        });
      }
    } else {
      napDiff.push({ field: "Phone", mapsValue: null, websiteValue: extractedNap.phone, status: "missing_on_maps", detail: "No phone number on Google Maps." });
    }

    if (maps.hours) {
      if (extractedNap.hours) {
        napDiff.push({ field: "Opening Hours", mapsValue: maps.hours, websiteValue: extractedNap.hours, status: "match", detail: "Opening hours shown on both Google Maps and website." });
        mapsPassed.push("Opening hours published on website");
      } else {
        mapsScore -= 15;
        napDiff.push({ field: "Opening Hours", mapsValue: maps.hours, websiteValue: null, status: "missing_on_site", detail: "Shown on Google Maps, missing on website." });
        issues.push({
          id: "maps-hours-missing-site",
          category: "maps",
          severity: "medium",
          title: "Opening hours missing on website",
          explanation: `Google Maps publishes "${maps.hours}", yet no opening hours pattern was found on the website.`,
          impact: "Publishing matching hours prevents lost walk-in customers.",
          ownerTitle: "Opening hours are missing on your website",
          ownerExplanation: `Google Maps shows your hours ("${maps.hours}"), but visitors on your website can't easily see when you are open.`,
        });
      }
    } else {
      napDiff.push({ field: "Opening Hours", mapsValue: null, websiteValue: extractedNap.hours, status: "missing_on_maps", detail: "No opening hours on Google Maps." });
    }

    if (maps.website) {
      const mapsHost = normalizeHost(maps.website);
      const siteHost = normalizeHost(home.url);
      if (mapsHost === siteHost) {
        napDiff.push({ field: "Website", mapsValue: maps.website, websiteValue: home.url, status: "match", detail: "Google Maps links to this exact website." });
        mapsPassed.push("Website link matches Google Maps");
      } else {
        mapsScore -= 18;
        napDiff.push({ field: "Website", mapsValue: maps.website, websiteValue: home.url, status: "mismatch", detail: `Google Maps points to ${mapsHost} instead of ${siteHost}.` });
        issues.push({
          id: "maps-website-mismatch",
          category: "maps",
          severity: "high",
          title: "Website domain mismatch on Google Maps",
          explanation: `Google Maps links to "${maps.website}", while the audited site is "${home.url}".`,
          impact: "Update your Google Business Profile URL so Maps traffic reaches the right site.",
          ownerTitle: "Google Maps links to a different website address",
          ownerExplanation: `Your Google Maps button sends customers to "${maps.website}" instead of "${home.url}".`,
        });
      }
    } else {
      napDiff.push({ field: "Website", mapsValue: null, websiteValue: home.url, status: "missing_on_maps", detail: "No website link set on Google Maps." });
    }
  }

  mapsScore = clamp(mapsScore);

  // =========================================================================
  // 3. Found on Google & AI — 25%
  // =========================================================================
  let seoScore = 100;
  const seoPassed: string[] = [];

  if (home.title && home.title.length >= 15 && home.title.length <= 68) {
    seoPassed.push(`Clear Google page title (${home.title.length} chars)`);
  } else if (!home.title) {
    seoScore -= 18;
    issues.push({
      id: "seo-missing-title",
      category: "seo",
      severity: "critical",
      title: "Missing <title> tag on homepage",
      explanation: "The homepage has no HTML title element.",
      impact: "Title is the strongest on-page signal for Google and AI search snippets.",
      ownerTitle: "Your website has no Google title",
      ownerExplanation: "Your homepage doesn't tell Google what your business is called or what you offer, which hurts your ranking.",
    });
  } else {
    seoScore -= 8;
    issues.push({
      id: "seo-title-length",
      category: "seo",
      severity: "medium",
      title: `Homepage <title> length suboptimal (${home.title.length} chars)`,
      explanation: `Current title "${home.title}" is outside the ideal 25–65 character window.`,
      impact: "Include primary service + city/district (e.g. '1020 Wien') for better local clicks.",
      ownerTitle: "Your Google title could attract more local clicks",
      ownerExplanation: `Your current title ("${home.title}") is too short or too long. Adding your main service and city/district helps locals find you.`,
    });
  }

  if (home.metaDescription && home.metaDescription.length >= 60 && home.metaDescription.length <= 165) {
    seoPassed.push(`Search summary text present (${home.metaDescription.length} chars)`);
  } else if (!home.metaDescription) {
    seoScore -= 14;
    issues.push({
      id: "seo-missing-meta-desc",
      category: "seo",
      severity: "high",
      title: "Missing meta description",
      explanation: "No <meta name=\"description\"> tag was found on the homepage.",
      impact: "Search engines auto-excerpt random page text instead of a compelling local pitch.",
      ownerTitle: "Missing Google search summary",
      ownerExplanation: "When locals see your business on Google, there is no short description explaining why they should click your website.",
    });
  } else {
    seoScore -= 6;
    issues.push({
      id: "seo-meta-desc-length",
      category: "seo",
      severity: "medium",
      title: `Meta description length suboptimal (${home.metaDescription.length} chars)`,
      explanation: "Aim for 110–155 characters summarizing service, location, and call to action.",
      impact: "Improves click-through rate from local Google results.",
      ownerTitle: "Google search summary is too short or gets cut off",
      ownerExplanation: "A crisp 2-sentence summary with your location and services encourages more people to click.",
    });
  }

  if (home.h1s.length === 1) {
    seoPassed.push(`Clear main headline: "${home.h1s[0].slice(0, 50)}"`);
  } else if (home.h1s.length === 0) {
    seoScore -= 12;
    issues.push({
      id: "seo-missing-h1",
      category: "seo",
      severity: "high",
      title: "Missing <h1> heading on homepage",
      explanation: "No <h1> element was found on the homepage.",
      impact: "Hurts both readability and search relevance.",
      ownerTitle: "No clear main headline on your homepage",
      ownerExplanation: "Your homepage lacks a clear top headline telling visitors and Google what your business does.",
    });
  } else {
    seoScore -= 6;
    issues.push({
      id: "seo-multiple-h1",
      category: "seo",
      severity: "medium",
      title: `Multiple <h1> tags found (${home.h1s.length})`,
      explanation: "Homepage contains more than one <h1> heading.",
      impact: "Use a single descriptive <h1> for the primary offering and <h2>/<h3> for sections.",
      ownerTitle: "Too many main headlines on your homepage",
      ownerExplanation: "Having one clear main headline makes your page easier to scan for both customers and Google.",
    });
  }

  if (home.canonical) {
    seoPassed.push("Preferred web address configured");
  } else {
    seoScore -= 8;
    issues.push({
      id: "seo-missing-canonical",
      category: "seo",
      severity: "medium",
      title: "Missing canonical URL (<link rel=\"canonical\">)",
      explanation: "No canonical link tag was found on the homepage.",
      impact: "Prevents duplicate www/non-www indexing in Google.",
      ownerTitle: "Preferred web address not set for Google",
      ownerExplanation: "Adding a simple tag tells Google which version of your web address to rank so you don't split your search strength.",
    });
  }

  if (hasLocalBusinessSchema(pages)) {
    seoPassed.push("Google & AI Business Card (LocalBusiness data) found");
  } else {
    seoScore -= 20;
    issues.push({
      id: "seo-missing-localbusiness-jsonld",
      category: "seo",
      severity: "high",
      title: "Missing LocalBusiness JSON-LD structured data",
      explanation: "No Schema.org LocalBusiness (or subtype) JSON-LD block was found.",
      impact: "Crucial for Google Rich Results and AI assistants (Grok, ChatGPT, Perplexity) to cite your hours, address, and phone.",
      ownerTitle: "Missing Google & AI Business Card",
      ownerExplanation: "Your website is missing the hidden business card that Google and AI assistants read to recommend your shop, hours, and phone number.",
    });
  }

  const anyTelLink = pages.some((p) => p.telLinks.length > 0);
  if (anyTelLink) {
    seoPassed.push("1-tap mobile call button present");
  } else {
    seoScore -= 12;
    issues.push({
      id: "seo-missing-tel-cta",
      category: "seo",
      severity: "high",
      title: "No clickable tel: call link found",
      explanation: "No <a href=\"tel:...\"> link was detected across crawled pages.",
      impact: "Over 65% of local searches happen on mobile; missing 1-tap calling directly loses leads.",
      ownerTitle: "Mobile visitors can't tap your phone number to call",
      ownerExplanation: "Most local customers visit from their phone. Without a tap-to-call button, many give up instead of typing your number manually.",
    });
  }

  if (home.viewport) {
    seoPassed.push("Mobile-friendly screen scaling enabled");
  } else {
    seoScore -= 12;
    issues.push({
      id: "seo-missing-viewport",
      category: "seo",
      severity: "critical",
      title: "Missing mobile viewport meta tag",
      explanation: "No <meta name=\"viewport\"> tag found on homepage.",
      impact: "Site renders zoomed-out on phones and fails Google mobile-first indexing.",
      ownerTitle: "Website is not set up properly for smartphones",
      ownerExplanation: "Your website may look tiny or zoomed-out on mobile phones, causing visitors to leave immediately.",
    });
  }

  if (home.ogTags["og:title"] && home.ogTags["og:description"]) {
    seoPassed.push("Clean WhatsApp / social link preview tags present");
  } else {
    seoScore -= 6;
    issues.push({
      id: "seo-missing-og",
      category: "seo",
      severity: "medium",
      title: "Incomplete Open Graph social preview tags",
      explanation: "Missing og:title and/or og:description tags.",
      impact: "Links shared on WhatsApp, LinkedIn, or X lack a clean preview card.",
      ownerTitle: "No clean preview card when shared on WhatsApp or social media",
      ownerExplanation: "When customers share your link with friends on WhatsApp or Facebook, it won't display a polished title and description.",
    });
  }

  seoScore = clamp(seoScore);

  // =========================================================================
  // 4. Mobile & Ease of Use — 20%
  // =========================================================================
  let a11yScore = 100;
  const a11yPassed: string[] = [];

  if (home.lang) {
    a11yPassed.push(`Page language set ("${home.lang}")`);
  } else {
    a11yScore -= 10;
    issues.push({
      id: "a11y-missing-lang",
      category: "a11y",
      severity: "medium",
      title: "Missing <html lang> attribute",
      explanation: "The root <html> element has no lang attribute (e.g. lang=\"de-AT\").",
      impact: "Screen readers and translation tools rely on lang for pronunciation.",
      ownerTitle: "Website language is not declared",
      ownerExplanation: "Setting your page language (e.g. German/Austria) helps browsers, translation tools, and accessibility readers work properly.",
    });
  }

  const totalImgs = pages.reduce((acc, p) => acc + p.imagesTotal, 0);
  const altImgs = pages.reduce((acc, p) => acc + p.imagesWithAlt, 0);
  if (totalImgs > 0) {
    const altPct = Math.round((altImgs / totalImgs) * 100);
    if (altPct >= 90) {
      a11yPassed.push(`Great image descriptions (${altImgs}/${totalImgs}, ${altPct}%)`);
    } else {
      const penalty = altPct < 50 ? 22 : 12;
      a11yScore -= penalty;
      issues.push({
        id: "a11y-missing-alt",
        category: "a11y",
        severity: altPct < 50 ? "high" : "medium",
        title: `Low image alt-text coverage (${altImgs}/${totalImgs} images, ${altPct}%)`,
        explanation: `${totalImgs - altImgs} images across crawled pages lack descriptive alt attributes.`,
        impact: "Blocks screen-reader users and wastes local image-search SEO signals.",
        ownerTitle: `${totalImgs - altImgs} website photos are missing text descriptions`,
        ownerExplanation: "Adding short photo descriptions helps visually impaired visitors and lets Google show your photos in local image searches.",
      });
    }
  } else {
    a11yPassed.push("No unlabeled images found");
  }

  const totalInputs = pages.reduce((acc, p) => acc + p.inputsTotal, 0);
  const labeledInputs = pages.reduce((acc, p) => acc + p.inputsWithLabel, 0);
  if (totalInputs > 0) {
    if (labeledInputs === totalInputs) {
      a11yPassed.push(`All ${totalInputs} form fields are clearly labeled`);
    } else {
      a11yScore -= 14;
      issues.push({
        id: "a11y-unlabeled-inputs",
        category: "a11y",
        severity: "high",
        title: `${totalInputs - labeledInputs} form inputs missing accessible labels`,
        explanation: "Contact or search inputs lack <label for> or aria-label attributes.",
        impact: "Makes contact forms hard to use with assistive tech and mobile autofill.",
        ownerTitle: "Contact form fields are missing proper labels",
        ownerExplanation: "Some fields in your contact form are not properly labeled, which breaks phone autofill and makes inquiries harder.",
      });
    }
  }

  const emptyLinks = pages.reduce((acc, p) => acc + p.emptyLinks, 0);
  if (emptyLinks > 0) {
    a11yScore -= Math.min(14, emptyLinks * 4);
    issues.push({
      id: "a11y-empty-links",
      category: "a11y",
      severity: "medium",
      title: `${emptyLinks} empty or placeholder links (# / javascript:)`,
      explanation: "Links without valid destinations or accessible text were found.",
      impact: "Confuses keyboard navigation and signals unfinished pages.",
      ownerTitle: `${emptyLinks} dead or empty buttons/links found`,
      ownerExplanation: "Some links on your site go nowhere, which can frustrate visitors clicking around on mobile.",
    });
  } else {
    a11yPassed.push("No dead placeholder links detected");
  }

  const htmlKb = Math.round(home.htmlBytes / 1024);
  if (htmlKb <= 150) {
    a11yPassed.push(`Fast, lightweight homepage (${htmlKb} KB)`);
  } else {
    a11yScore -= htmlKb > 350 ? 18 : 10;
    issues.push({
      id: "perf-large-html",
      category: "a11y",
      severity: htmlKb > 350 ? "high" : "medium",
      title: `Heavy homepage HTML payload (${htmlKb} KB)`,
      explanation: "Large inline HTML/CSS slows down initial mobile rendering.",
      impact: "Trim unused inline styles/scripts to improve Largest Contentful Paint (LCP).",
      ownerTitle: `Homepage is heavy (${htmlKb} KB) and may load slowly on mobile`,
      ownerExplanation: "Slow mobile pages lose impatient local visitors before they even see your offer.",
    });
  }

  if (home.renderBlockingScripts > 2) {
    a11yScore -= Math.min(18, home.renderBlockingScripts * 4);
    issues.push({
      id: "perf-render-blocking",
      category: "a11y",
      severity: "medium",
      title: `${home.renderBlockingScripts} render-blocking scripts in <head>`,
      explanation: "Synchronous <script src> tags without defer/async delay first paint.",
      impact: "Add defer to non-critical scripts for faster mobile load.",
      ownerTitle: "Scripts are delaying how fast your homepage appears",
      ownerExplanation: "A small tweak by your web developer can make the page appear noticeably faster on smartphones.",
    });
  } else {
    a11yPassed.push("Minimal page-blocking scripts");
  }

  a11yScore = clamp(a11yScore);

  // Context-aware classification, contact extraction, dynamic criteria & adaptive weights
  const contacts = extractContacts(crawl, maps, extractedNap, lang);
  const siteProfile = classifySiteProfile(crawl, maps, extractedNap, lang);
  const { criteria: dynamicCriteria, score: dynamicScore } = deriveDynamicCriteria(
    siteProfile,
    crawl,
    maps,
    contacts,
    extractedNap,
    lang
  );
  const adaptive = computeAdaptiveBreakdown(
    siteProfile,
    { dach: dachScore, maps: mapsScore, seo: seoScore, a11y: a11yScore },
    hasMapsData,
    dynamicScore,
    lang
  );

  const categories: CategoryScore[] = [
    {
      key: "dach",
      label: "Legal & Trust (Impressum & Privacy)",
      technicalLabel: "DACH Legal & Trust",
      weight: adaptive.weights.dach,
      score: dachScore,
      summary: "Impressum, Datenschutz (GDPR), business details, and privacy hygiene.",
      passedChecks: dachPassed,
    },
    {
      key: "maps",
      label: "Google Maps Match",
      technicalLabel: "Google Maps NAP Consistency",
      weight: adaptive.weights.maps,
      score: adaptive.weights.maps === 0 ? 100 : mapsScore,
      summary:
        adaptive.weights.maps === 0
          ? lang === "de"
            ? "Nicht relevant für diesen Website-Typ (0 % gewichtet)."
            : "Not applicable for this website type (weighted at 0%)."
          : hasMapsData
            ? `Compared your website against Google Maps (${maps.status}).`
            : "Google Maps check not loaded — neutral baseline applied.",
      passedChecks: mapsPassed,
    },
    {
      key: "seo",
      label: "Found on Google & AI",
      technicalLabel: "Local SEO & AI-Search Readiness",
      weight: adaptive.weights.seo,
      score: seoScore,
      summary: "Google title, summary, AI business card, mobile call button, and social previews.",
      passedChecks: seoPassed,
    },
    {
      key: "a11y",
      label: "Mobile & Ease of Use",
      technicalLabel: "Accessibility & Performance Hints",
      weight: adaptive.weights.a11y,
      score: a11yScore,
      summary: "Photo descriptions, contact form labels, clean links, and mobile speed hints.",
      passedChecks: a11yPassed,
    },
  ];

  const overallScore = adaptive.overallScore;
  const finalScore = crawl.unreachable || crawl.researchMode ? Math.min(overallScore, 35) : overallScore;

  // Reachability / research-only findings (site unreachable or business without website)
  if (crawl.unreachable || crawl.researchMode) {
    const isDe = lang === "de";
    const reason = crawl.unreachableReason || (isDe ? "nicht erreichbar" : "unreachable");
    if (crawl.researchMode === "no-website") {
      issues.unshift({
        id: "site-no-website",
        category: "seo",
        severity: "critical",
        title: isDe ? "Keine eigene Website gefunden" : "No own website found",
        explanation: isDe
          ? "Für diesen Betrieb konnte weder über Google Maps, OpenStreetMap noch per Recherche eine eigene Website gefunden werden. Die Bewertung basiert daher auf Recherche- und Branchendaten."
          : "No own website could be found for this business via Google Maps, OpenStreetMap or research. The assessment is therefore based on research and listing data.",
        impact: isDe
          ? "Ohne Website verlieren Sie Kunden, die Öffnungszeiten, Speisekarte, Leistungen oder Kontakt online suchen."
          : "Without a website you lose customers who look up opening hours, menu, services or contact details online.",
        ownerTitle: isDe ? "Einfache Website erstellen oder im Google-Profil verlinken" : "Launch a simple website or link one in your Google profile",
        ownerExplanation: isDe
          ? "Eine einfache Seite mit Leistungen, Öffnungszeiten, Adresse, Telefon (klickbar) und Impressum reicht für den Start. Verlinken Sie sie im Google-Unternehmensprofil."
          : "A simple page with services, opening hours, address, clickable phone and legal notice is enough to start. Link it in your Google Business Profile.",
      });
    } else {
      issues.unshift({
        id: "site-unreachable",
        category: "seo",
        severity: "critical",
        title: isDe ? "Website nicht zuverlässig erreichbar" : "Website not reliably reachable",
        explanation: isDe
          ? "Die Website konnte trotz mehrerer Versuche (Olostep, Apify, Direktabruf, Startseite, www/ohne www, http) nicht geladen werden: " + reason + ". Der Bericht basiert auf automatischer Recherche (Grok / Google Maps / OpenStreetMap)."
          : "The website could not be loaded despite several attempts (Olostep, Apify, direct fetch, root page, www/non-www, http): " + reason + ". This report is based on automated research (Grok / Google Maps / OpenStreetMap).",
        impact: isDe
          ? "Wenn Besucher oder Google die Seite nicht erreichen, gehen Anfragen und Rankings verloren."
          : "If visitors or Google cannot reach the site, enquiries and rankings are lost.",
        ownerTitle: isDe ? "Erreichbarkeit beim Hoster prüfen lassen" : "Have your hosting provider check availability",
        ownerExplanation: isDe
          ? "Bitten Sie Hoster oder Techniker, Server-Erreichbarkeit, DNS, SSL-Zertifikat, Ladezeit und Bot-/Firewall-Sperren zu prüfen."
          : "Ask your host or technician to check server availability, DNS, SSL certificate, load time and bot/firewall blocks.",
        evidence: reason,
      });
    }
  }
  if (crawl.httpsBroken && !crawl.unreachable) {
    const isDe = lang === "de";
    issues.unshift({
      id: "site-https-broken",
      category: "seo",
      severity: "critical",
      title: isDe ? "HTTPS/SSL-Verbindung fehlerhaft" : "HTTPS/SSL connection broken",
      explanation: isDe
        ? "Der sichere HTTPS-Aufruf ist fehlgeschlagen (Zertifikat/TLS); Inhalte konnten nur über eine Ausweichvariante geladen werden."
        : "The secure HTTPS request failed (certificate/TLS); content could only be loaded via a fallback variant.",
      impact: isDe
        ? "Browser zeigen Besuchern eine Sicherheitswarnung — viele springen sofort ab, Google wertet das negativ."
        : "Browsers show visitors a security warning — many leave immediately and Google rates this negatively.",
      ownerTitle: isDe ? "SSL-Zertifikat erneuern" : "Renew the SSL certificate",
      ownerExplanation: isDe
        ? "Lassen Sie ein gültiges SSL-Zertifikat (z. B. Let's Encrypt) für Domain und www-Variante einrichten und HTTPS erzwingen."
        : "Have a valid SSL certificate (e.g. Let's Encrypt) set up for the domain and www variant and enforce HTTPS.",
    });
  }

  if (crawl.researchMode) {
    // Nothing was actually crawled — drop findings that assume homepage content was analysed.
    for (let i = issues.length - 1; i >= 0; i--) {
      if (!issues[i].id.startsWith("site-")) issues.splice(i, 1);
    }
  }

  const weightedIssues = applyIssuePointDeductions(issues, adaptive.weights);
  const sevRank: Record<string, number> = { critical: 0, high: 1, medium: 2 };
  weightedIssues.sort((a, b) => sevRank[a.severity] - sevRank[b.severity]);

  const rawResult: AuditResult = {
    overallScore: finalScore,
    grade: computeGrade(finalScore),
    categories,
    issues: weightedIssues,
    napDiff,
    securityAdvisories: [],
    dachDisclaimer: DACH_DISCLAIMER,
    extractedNap,
    siteProfile,
    scoreBreakdown: adaptive.scoreBreakdown,
    dynamicCriteria,
    contacts,
  };
  return applyLanguage(rawResult, lang);
}
