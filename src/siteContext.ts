import {
  AppLang,
  AuditIssue,
  ContactInfo,
  CrawlResult,
  DynamicCriterion,
  ExtractedNap,
  IssueCategory,
  MapsListing,
  PageRole,
  ScoreBreakdownItem,
  SiteProfile,
  SiteType,
} from "./types";

function clamp(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

function pageRoleLabel(role: PageRole, lang: AppLang): string {
  const de: Record<PageRole, string> = {
    home: "Startseite",
    impressum: "Impressum",
    datenschutz: "Datenschutz",
    kontakt: "Kontakt",
    about: "Über uns",
    other: "Unterseite",
  };
  const en: Record<PageRole, string> = {
    home: "Homepage",
    impressum: "Imprint",
    datenschutz: "Privacy",
    kontakt: "Contact",
    about: "About",
    other: "Subpage",
  };
  return lang === "de" ? de[role] : en[role];
}

function normalizePhoneDigits(phone: string): string {
  const digits = phone.replace(/[^0-9]/g, "");
  if (digits.startsWith("00")) return digits.slice(2);
  if (digits.startsWith("0") && digits.length >= 7) return digits.slice(1);
  return digits;
}

const KNOWN_TLDS = "(?:at|de|ch|cz|com|org|net|eu|io|info|biz|co|me|dev|app|ai|edu|gov|uk|fr|it|nl|pl|sk|hu|si|hr|es|pt|be|se|no|dk|fi|ie|lu|li|us|ca)";
const CLEAN_EMAIL_RX = new RegExp("([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\." + KNOWN_TLDS + ")(?![a-z0-9])", "g");

function sanitizeEmailCandidate(raw: string, fromMailto: boolean): string | null {
  const trimmed = raw.replace(/^mailto:/i, "").split("?")[0].trim();
  const m = trimmed.match(new RegExp("([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\." + KNOWN_TLDS + ")(?![a-z0-9])"));
  if (!m) return null;
  let candidate = m[1];
  // When scraped from glued HTML text (e.g. "745info@..." or "Bruchsalinfo@..."), trim obvious glued prefix before common local parts
  if (!fromMailto) {
    candidate = candidate.replace(/^(?:\d{2,}|[A-Z][a-z]+)(?=(?:info|kontakt|contact|office|mail|hello|hallo|service|support|reservierung)@)/, "");
  }
  const lower = candidate.toLowerCase();
  if (/\.(png|jpe?g|gif|svg|webp|ico|css|js|woff2?|ttf)$/i.test(lower)) return null;
  if (/@(example\.com|sentry\.io|wixpress\.com|localhost|domain\.tld|test\.com)/i.test(lower)) return null;
  if (candidate.length > 80) return null;
  return candidate;
}

function isLikelyValidPhone(phone: string): boolean {
  const cleaned = phone.trim();
  if (!cleaned || cleaned.length < 6 || cleaned.length > 28) return false;
  // Reject ISO dates like 2026-12-18 or timestamps
  if (/^\d{4}[-./]\d{2}[-./]\d{2}/.test(cleaned)) return false;
  const digits = cleaned.replace(/[^0-9]/g, "");
  return digits.length >= 6 && digits.length <= 16;
}

function extractPublishedOwnerFromText(text: string): string | undefined {
  const patterns = [
    /(?:Medieninhaber(?:in)?|Inhaber(?:in)?|Geschäftsführer(?:in)?|Verantwortlich(?:er)?|Betreiber(?:in)?|Firma)\s*[:\-–]\s*([^\n\r|•]{3,75})/i,
  ];
  for (const rx of patterns) {
    const m = text.match(rx);
    if (m && m[1]) {
      const candidate = m[1]
        .replace(/\s+/g, " ")
        .replace(/[.,;:\-]+$/, "")
        .trim();
      if (candidate.length >= 3 && candidate.length <= 75 && !/^(https?:|www\.|@)/i.test(candidate)) {
        return candidate;
      }
    }
  }
  return undefined;
}

function extractSchemaOrgName(crawl: CrawlResult): string | undefined {
  for (const p of crawl.pages) {
    for (const item of p.jsonLd || []) {
      const rec = item as Record<string, unknown> | null;
      if (!rec || typeof rec !== "object") continue;
      const t = Array.isArray(rec["@type"]) ? rec["@type"].join(" ") : String(rec["@type"] || "");
      if (/(Organization|LocalBusiness|Restaurant|Store|Person|Corporation|MedicalBusiness)/i.test(t)) {
        const name = typeof rec.name === "string" ? rec.name.trim() : "";
        if (name.length >= 2 && name.length <= 80) return name;
      }
    }
  }
  return undefined;
}

function extractSchemaAddress(crawl: CrawlResult): string | undefined {
  for (const p of crawl.pages) {
    for (const item of p.jsonLd || []) {
      const rec = item as Record<string, unknown> | null;
      if (!rec || typeof rec !== "object") continue;
      const addr = rec.address as Record<string, unknown> | string | undefined;
      if (typeof addr === "string" && addr.trim().length >= 6) return addr.trim();
      if (addr && typeof addr === "object") {
        const parts = [addr.streetAddress, addr.postalCode, addr.addressLocality, addr.addressCountry]
          .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
          .map((x) => x.trim());
        if (parts.length >= 2) return parts.join(", ");
      }
    }
  }
  return undefined;
}

function resolveHref(baseUrl: string, href: string): string | null {
  try {
    return new URL(href, baseUrl).toString();
  } catch {
    return null;
  }
}

/**
 * Extracts ONLY genuinely published contact details from crawled pages & Google Maps.
 * Never guesses person names from email handles.
 */
export function extractContacts(
  crawl: CrawlResult,
  maps: MapsListing,
  extractedNap: ExtractedNap,
  lang: AppLang = "de"
): ContactInfo {
  const emailMap = new Map<string, { value: string; source: string }>();
  const phoneMap = new Map<string, { value: string; source: string }>();
  const socialMap = new Map<string, { platform: string; url: string }>();

  // Prefer Impressum & Kontakt first so their source label wins
  const roleOrder: Record<PageRole, number> = {
    impressum: 0,
    kontakt: 1,
    home: 2,
    about: 3,
    datenschutz: 4,
    other: 5,
  };
  const sortedPages = [...crawl.pages].sort((a, b) => roleOrder[a.role] - roleOrder[b.role]);

  for (const page of sortedPages) {
    const srcLabel = pageRoleLabel(page.role, lang);
    const mailtoEmails = (page.mailtoLinks || []).map((v) => ({ raw: v, mailto: true }));
    const foundEmails = (page.emailsFound || []).map((v) => ({ raw: v, mailto: false }));
    const textMatches = Array.from(page.fullText.matchAll(CLEAN_EMAIL_RX)).map((m) => ({ raw: m[1], mailto: false }));
    for (const entry of [...mailtoEmails, ...foundEmails, ...textMatches]) {
      const cleaned = sanitizeEmailCandidate(entry.raw, entry.mailto);
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (!emailMap.has(key)) {
        emailMap.set(key, { value: cleaned, source: srcLabel });
      }
    }

    const rawPhones = [...(page.telLinks || []), ...(page.phonesFound || [])];
    for (const raw of rawPhones) {
      const cleaned = raw.replace(/^tel:/i, "").replace(/\s+/g, " ").trim();
      if (!isLikelyValidPhone(cleaned)) continue;
      const key = normalizePhoneDigits(cleaned);
      if (key.length >= 6 && !phoneMap.has(key)) {
        phoneMap.set(key, { value: cleaned, source: srcLabel });
      }
    }

    for (const link of page.links || []) {
      const abs = resolveHref(page.url, link.href);
      if (!abs) continue;
      if (/sharer\.php|intent\/tweet|share\?|facebook\.com\/sharer/i.test(abs)) continue;
      let platform: string | null = null;
      if (/^https?:\/\/(www\.)?linkedin\.com\//i.test(abs)) platform = "LinkedIn";
      else if (/^https?:\/\/(www\.)?instagram\.com\//i.test(abs)) platform = "Instagram";
      else if (/^https?:\/\/(www\.)?facebook\.com\//i.test(abs)) platform = "Facebook";
      else if (/^https?:\/\/(www\.)?(x\.com|twitter\.com)\//i.test(abs)) platform = "X";
      else if (/^https?:\/\/(www\.)?github\.com\//i.test(abs)) platform = "GitHub";
      else if (/^https?:\/\/(www\.)?youtube\.com\//i.test(abs)) platform = "YouTube";
      if (platform && !socialMap.has(platform)) {
        socialMap.set(platform, { platform, url: abs });
      }
    }
  }

  if (maps.status !== "skipped" && maps.phone && isLikelyValidPhone(maps.phone)) {
    const key = normalizePhoneDigits(maps.phone);
    if (key.length >= 6 && !phoneMap.has(key)) {
      phoneMap.set(key, { value: maps.phone.trim(), source: "Google Maps" });
    }
  }

  const impressumPage = crawl.pages.find((p) => p.role === "impressum");
  const contactPage = crawl.pages.find((p) => p.role === "kontakt");
  const home = crawl.pages[0];

  const findLinkUrl = (rx: RegExp): string | undefined => {
    if (!home) return undefined;
    const hit = (home.links || []).find((l) => rx.test(`${l.href} ${l.text}`));
    return hit ? resolveHref(home.url, hit.href) || undefined : undefined;
  };

  const impressumUrl = impressumPage?.url || findLinkUrl(/impressum|imprint|offenlegung/i);
  const contactPageUrl = contactPage?.url || findLinkUrl(/kontakt|contact/i);

  const explicitImpressumOwner = impressumPage ? extractPublishedOwnerFromText(impressumPage.fullText) : undefined;
  const schemaOwner = extractSchemaOrgName(crawl);
  const companyOrOwner =
    (maps.status !== "skipped" ? maps.name?.trim() : undefined) ||
    explicitImpressumOwner ||
    schemaOwner ||
    extractedNap.name?.trim() ||
    undefined;

  const address =
    (maps.status !== "skipped" ? maps.address?.trim() : undefined) ||
    extractSchemaAddress(crawl) ||
    extractedNap.address?.trim() ||
    undefined;

  return {
    companyOrOwner,
    emails: Array.from(emailMap.values()).slice(0, 5),
    phones: Array.from(phoneMap.values()).slice(0, 5),
    address,
    contactPageUrl,
    impressumUrl,
    socials: Array.from(socialMap.values()).slice(0, 6),
  };
}

/**
 * Classifies the website type, industry hint, business risk level, and agent weighting decision.
 */
export function classifySiteProfile(
  crawl: CrawlResult,
  maps: MapsListing,
  extractedNap: ExtractedNap,
  lang: AppLang = "de"
): SiteProfile {
  const isDe = lang === "de";
  const home = crawl.pages[0];
  const homeText = home
    ? `${home.title} ${home.metaDescription} ${home.h1s.join(" ")} ${home.textSnippet} ${home.fullText.slice(0, 2500)}`.toLowerCase()
    : "";
  const nonLegalPages = crawl.pages.filter((p) => p.role !== "datenschutz");
  const allText = (nonLegalPages.length ? nonLegalPages : crawl.pages)
    .map((p) => `${p.title} ${p.metaDescription} ${p.h1s.join(" ")} ${p.textSnippet} ${p.fullText.slice(0, 2200)}`)
    .join(" ")
    .toLowerCase();
  const allLinks = crawl.pages
    .flatMap((p) => (p.links || []).map((l) => `${l.href} ${l.text}`))
    .join(" ")
    .toLowerCase();
  const jsonLdTypes = crawl.pages
    .flatMap((p) => p.jsonLd || [])
    .map((item) => {
      const rec = item as Record<string, unknown> | null;
      return rec && rec["@type"] ? String(rec["@type"]) : "";
    })
    .join(" ")
    .toLowerCase();
  const mapsCats = (maps.categories || []).join(" ").toLowerCase();
  const combined = `${crawl.rootUrl.toLowerCase()} ${allText} ${allLinks} ${jsonLdTypes} ${mapsCats}`;

  // 1. E-Commerce / High-Traffic Shop / Booking Portal signals
  const ecomHits = [
    /\b(warenkorb|shopping\s*cart|add\s*to\s*cart|in\s*den\s*warenkorb|checkout|zur\s*kasse)\b/i.test(combined),
    /\b(woocommerce|shopify|shopware|magento|prestashop|online\s*shop|onlineshop|webshop)\b/i.test(combined),
    /\b(widerrufsrecht|versandkosten|lieferzeit|artikelnummer|produktkatalog|bestellen)\b/i.test(combined),
    /\b(product|offer|shoppingcart)\b/i.test(jsonLdTypes),
  ].filter(Boolean).length;

  // 2. Local Business (Restaurant, Gastro, Craft, Practice, Local Service) signals
  const gastroMatch =
    /\b(restaurant|caf[eé]|gasthaus|gasthof|wirtshaus|pizzeria|bistro|bar|heuriger|bäckerei|konditorei|speisekarte|tisch\s*reservier|mittagsmenü|küche|kaffeehaus|sushi|kebap|burger|gastronomie)\b/i.test(
      combined
    );
  const craftPracticeMatch =
    /\b(handwerk|installateur|elektriker|tischler|schlosser|maler|dachdecker|bauunternehmen|kfz|werkstatt|friseur|kosmetik|massage|physiotherapie|zahnarzt|arztpraxis|ordination|apotheke|rechtsanwalt|steuerberater|notar|immobilien|hotel|pension|ferienwohnung|fitnessstudio|fahrschule|tierarzt)\b/i.test(
      combined
    );
  const hasLiveMaps = maps.status === "live" || maps.status === "manual" || maps.status === "demo-mock";
  const hasOpeningHours = Boolean(extractedNap.hours || (hasLiveMaps && maps.hours));
  const localSchema = /(restaurant|localbusiness|foodestablishment|bakery|cafe|barorpub|dentist|physician|hairsalon|hotel|store|autorepair)/i.test(
    jsonLdTypes
  );

  // 3. Personal / Portfolio / Dev / Hobby site signals
  const personalSignals = [
    /\b(github\.com|gitlab\.com|codepen\.io|dev\.to|stackoverflow)\b/i.test(allLinks),
    /\b(portfolio|persönliche\s*website|personal\s*site|über\s*mich|about\s*me|lebenslauf|resume|cv|mein\s*blog|my\s*blog|hobby|projekte|projects|software\s*developer|web\s*developer|entwickler|maker|homelab|self-hosted)\b/i.test(
      combined
    ),
    /\bperson\b/i.test(jsonLdTypes),
  ].filter(Boolean).length;

  // Check corporate/SaaS signals strictly on homepage (Datenschutz/Impressum boilerplate always mentions hosting GmbHs like World4You/Google)
  const corporateLegalForm = /\b(gmbh|ag|kg|og|co\.?\s*kg|inc\.|ltd\.|llc|corp\.|holding|enterprise|saas|b2b|agentur|consulting)\b/i.test(
    homeText
  );
  const saasSignals = /\b(saas|platform|plattform|api\s*docs|pricing|preise\s*&\s*pläne|enterprise|cloud\s*platform|b2b|case\s*studies|karriere|careers|demo\s*buchen|book\s*a\s*demo)\b/i.test(
    homeText
  );
  const hasRealLiveMaps = maps.status === "live" || maps.status === "manual";

  let siteType: SiteType = "local_business";
  let industryHint = isDe ? "Lokaler Betrieb / Dienstleister" : "Local Business / Service";

  if (ecomHits >= 2) {
    siteType = "ecommerce_high_traffic";
    industryHint = isDe ? "Online-Shop / E-Commerce" : "Online Shop / E-Commerce";
  } else if (gastroMatch || localSchema || (craftPracticeMatch && (hasLiveMaps || hasOpeningHours))) {
    siteType = "local_business";
    industryHint = gastroMatch
      ? isDe
        ? "Gastronomie / Restaurant & Café"
        : "Gastronomy / Restaurant & Café"
      : craftPracticeMatch
        ? isDe
          ? "Lokaler Fachbetrieb / Praxis / Handwerk"
          : "Local Trade / Practice / Service"
        : isDe
          ? "Lokaler Betrieb"
          : "Local Business";
  } else if (
    (personalSignals >= 1 && !corporateLegalForm && !gastroMatch && !craftPracticeMatch) ||
    (!hasRealLiveMaps && !corporateLegalForm && !gastroMatch && !craftPracticeMatch && !saasSignals && (home?.fullText.length || 0) < 5500)
  ) {
    siteType = "personal_portfolio";
    industryHint = /github|developer|entwickler|software|code|homelab|it\b/i.test(combined)
      ? isDe
        ? "Persönliche Entwickler-/Portfolio-Website"
        : "Personal Developer / Portfolio Site"
      : isDe
        ? "Persönliche Website / Blog / Portfolio"
        : "Personal Website / Blog / Portfolio";
  } else if (saasSignals || corporateLegalForm) {
    siteType = "corporate_saas";
    industryHint = saasSignals
      ? isDe
        ? "B2B / Software / SaaS-Unternehmen"
        : "B2B / Software / SaaS Company"
      : isDe
        ? "Unternehmen / Agentur / B2B"
        : "Corporate / Agency / B2B";
  } else if (hasLiveMaps || hasOpeningHours || craftPracticeMatch) {
    siteType = "local_business";
    industryHint = isDe ? "Lokaler Betrieb" : "Local Business";
  } else {
    siteType = "personal_portfolio";
    industryHint = isDe ? "Persönliche Website / Info-Seite" : "Personal Website / Info Site";
  }

  if (siteType === "personal_portfolio") {
    return {
      siteType,
      siteTypeLabel: isDe ? "Persönliche Website / Portfolio" : "Personal Website / Portfolio",
      industryHint,
      riskLevel: "low",
      riskReason: isDe
        ? "Geringes Geschäftsrisiko (keine Online-Bestellungen, kein Ladenlokal) — Fokus auf Technik, Sicherheit, Klarheit & Kontakt."
        : "Low commercial risk (no online checkout or physical storefront) — focusing on tech, security, clarity & contact.",
      agentDecision: isDe
        ? "Persönliche/Portfolio-Website erkannt → Google Maps wurde auf 0 % (nicht relevant) gesetzt; mehr Gewicht auf Mobil/UX (30 %), dynamische Portfolio-Kriterien (25 %) und Sichtbarkeit (25 %)."
        : "Personal/portfolio site detected → Google Maps set to 0% (not applicable); higher weight on Mobile/UX (30%), dynamic portfolio criteria (25%), and Visibility (25%).",
    };
  }

  if (siteType === "ecommerce_high_traffic") {
    const hasPhysical = hasLiveMaps;
    return {
      siteType,
      siteTypeLabel: isDe ? "Online-Shop / High-Traffic-Portal" : "E-Commerce / High-Traffic Portal",
      industryHint,
      riskLevel: "high",
      riskReason: isDe
        ? "Hohe Auswirkung bei Fehlern (Kundendaten, Checkout, DSGVO, Abmahn- & Sicherheitsrisiko)."
        : "High impact on failure (customer data, checkout trust, GDPR, legal & security exposure).",
      agentDecision: isDe
        ? hasPhysical
          ? "Online-Shop mit Standort erkannt → Hohes Gewicht auf Recht/DSGVO (30 %), Sicherheit/UX (25 %) & Shop-Kriterien (20 %); Google Maps auf 10 %."
          : "Reiner Online-Shop erkannt → Google Maps auf 0 % gesetzt; höchstes Gewicht auf Recht/DSGVO (30 %), Technik/UX (30 %) & Shop-Vertrauen (25 %)."
        : hasPhysical
          ? "Online shop with physical store detected → High weight on Legal/GDPR (30%), Security/UX (25%) & Shop criteria (20%); Google Maps at 10%."
          : "Pure online shop detected → Google Maps set to 0%; highest weight on Legal/GDPR (30%), Tech/UX (30%) & Shop trust (25%).",
    };
  }

  if (siteType === "corporate_saas") {
    const hasPhysical = hasLiveMaps;
    return {
      siteType,
      siteTypeLabel: isDe ? "Unternehmen / B2B / SaaS" : "Corporate / B2B / SaaS",
      industryHint,
      riskLevel: "medium",
      riskReason: isDe
        ? "Mittleres Geschäftsrisiko — professioneller Eindruck, DSGVO/Impressum, Sichtbarkeit und klare B2B-Kontaktwege zählen."
        : "Medium commercial risk — professional trust, legal compliance, discoverability, and clear B2B lead paths matter most.",
      agentDecision: isDe
        ? hasPhysical
          ? "B2B-/Unternehmens-Website mit Standort erkannt → Ausgewogene Gewichtung mit Fokus auf Recht (25 %), SEO (25 %), UX/Technik (25 %) & B2B-Kriterien (15 %)."
          : "B2B-/SaaS-Website ohne Laufkundschaft erkannt → Google Maps auf 0 % gesetzt; Fokus auf UX/Technik (30 %), Recht (25 %), SEO (25 %) & B2B-Kriterien (20 %)."
        : hasPhysical
          ? "Corporate/B2B site with office detected → Balanced weighting across Legal (25%), SEO (25%), UX/Tech (25%) & B2B criteria (15%)."
          : "B2B/SaaS site without walk-in traffic detected → Google Maps set to 0%; focus on UX/Tech (30%), Legal (25%), SEO (25%) & B2B criteria (20%).",
    };
  }

  // local_business
  return {
    siteType: "local_business",
    siteTypeLabel: isDe ? "Lokaler Betrieb / Gastronomie" : "Local Business / Hospitality",
    industryHint,
    riskLevel: "medium",
    riskReason: isDe
      ? "Laufender Kundenkontakt vor Ort — fehlende Öffnungszeiten, Telefon-Links, Google-Maps-Fehler oder Impressumslücken kosten direkt Gäste/Kunden."
      : "Ongoing local customer traffic — missing opening hours, tap-to-call, Google Maps mismatches, or legal gaps directly cost customers.",
    agentDecision: isDe
      ? `Lokalen Betrieb (${industryHint}) erkannt → Hohes Gewicht auf Google Maps (25 %), Recht & Vertrauen (25 %) und Mobil/Klick-to-Call (25 %) plus branchenspezifische Kriterien (10 %).`
      : `Local business (${industryHint}) detected → High weight on Google Maps (25%), Legal & Trust (25%), and Mobile/Tap-to-Call (25%) plus branch-specific criteria (10%).`,
  };
}

/**
 * Derives 3 deterministic, website-specific dynamic criteria and a 0-100 dynamic score.
 */
export function deriveDynamicCriteria(
  profile: SiteProfile,
  crawl: CrawlResult,
  maps: MapsListing,
  contacts: ContactInfo,
  extractedNap: ExtractedNap,
  lang: AppLang = "de"
): { criteria: DynamicCriterion[]; score: number } {
  const isDe = lang === "de";
  const home = crawl.pages[0];
  const allText = crawl.pages.map((p) => `${p.title} ${p.metaDescription} ${p.fullText}`).join(" ").toLowerCase();
  const allLinks = crawl.pages.flatMap((p) => (p.links || []).map((l) => `${l.href} ${l.text}`)).join(" ").toLowerCase();
  const combined = `${allText} ${allLinks}`;
  const criteria: DynamicCriterion[] = [];

  if (profile.siteType === "personal_portfolio") {
    const hasBio = Boolean(home?.h1s.length && (home.metaDescription.length >= 30 || home.fullText.length >= 250));
    criteria.push({
      id: "dyn-portfolio-positioning",
      title: isDe ? "Klare Vorstellung & Positionierung" : "Clear bio & positioning",
      status: hasBio ? "pass" : "warn",
      impact: "medium",
      pointsDelta: hasBio ? 0 : -5,
      detail: hasBio
        ? isDe ? "Überschrift und Beschreibung machen sofort klar, wofür die Seite steht." : "Headline and intro make the site's purpose clear immediately."
        : isDe ? "Kurze Vorstellungs-Zeile oder Meta-Beschreibung ergänzen." : "Add a short positioning headline or meta description.",
    });

    const hasProjectsOrGithub = /github|gitlab|projekt|project|portfolio|work|blog|artikel|post/i.test(combined);
    criteria.push({
      id: "dyn-portfolio-projects",
      title: isDe ? "Projekte, Blog oder GitHub-Profile verlinkt" : "Projects, blog, or GitHub links present",
      status: hasProjectsOrGithub ? "pass" : "warn",
      impact: "medium",
      pointsDelta: hasProjectsOrGithub ? 0 : -4,
      detail: hasProjectsOrGithub
        ? isDe ? "Verweise auf eigene Projekte, Beiträge oder Profile gefunden." : "Links or sections for projects, articles, or profiles detected."
        : isDe ? "Verlinke Projekte oder GitHub/LinkedIn, damit Besucher sofort Arbeitsproben sehen." : "Link projects or GitHub/LinkedIn so visitors can see your work.",
    });

    const hasReachableContact = contacts.emails.length > 0 || contacts.socials.length > 0 || Boolean(contacts.contactPageUrl);
    criteria.push({
      id: "dyn-portfolio-contact",
      title: isDe ? "Direkter Kontaktweg oder Social-Profil" : "Direct contact path or social profile",
      status: hasReachableContact ? "pass" : "fail",
      impact: "high",
      pointsDelta: hasReachableContact ? 0 : -8,
      detail: hasReachableContact
        ? isDe ? "E-Mail, Kontaktseite oder Social-Profil direkt erreichbar." : "Email, contact page, or social profile is directly reachable."
        : isDe ? "Keine E-Mail-Adresse, Kontaktseite oder Social-Verlinkung gefunden." : "No email, contact page, or social link found.",
    });
  } else if (profile.siteType === "local_business") {
    const isGastro = /gastro|restaurant|caf[eé]|speise|bistro|pizzeria/i.test(`${profile.industryHint} ${combined}`);
    const hasOffer = isGastro
      ? /speisekarte|menü|menu|karte|gerichte|getränke|mittagsmenü|frühstück|küche/i.test(combined)
      : /leistungen|angebot|service|preise|tarife|behandlung|reparatur|sortiment/i.test(combined);
    criteria.push({
      id: "dyn-local-offer",
      title: isGastro
        ? isDe ? "Speisekarte / kulinarisches Angebot auffindbar" : "Menu / food offering clearly visible"
        : isDe ? "Leistungsangebot klar dargestellt" : "Services / offering clearly presented",
      status: hasOffer ? "pass" : "fail",
      impact: "high",
      pointsDelta: hasOffer ? 0 : -6,
      detail: hasOffer
        ? isDe ? "Relevante Angebots-/Speisekarten-Hinweise auf der Website gefunden." : "Clear menu/service signals found on the website."
        : isDe ? "Gäste/Kunden suchen zuerst nach Speisekarte oder Leistungen — klar im Menü verlinken." : "Visitors look for menu or services first — link them prominently.",
    });

    const hasHours = Boolean(extractedNap.hours || (maps.status !== "skipped" && maps.hours) || /öffnungszeiten|opening\s*hours|mo\s*[–\-]\s*fr|täglich\s*\d/i.test(combined));
    criteria.push({
      id: "dyn-local-hours",
      title: isDe ? "Öffnungszeiten klar erkennbar" : "Opening hours clearly visible",
      status: hasHours ? "pass" : "warn",
      impact: "medium",
      pointsDelta: hasHours ? 0 : -4,
      detail: hasHours
        ? isDe ? "Öffnungszeiten sind auf der Website oder im Google-Maps-Abgleich vorhanden." : "Opening hours are visible on the site or matched listing."
        : isDe ? "Keine klaren Öffnungszeiten im Text erkannt — im Header/Footer gut sichtbar platzieren." : "No clear opening hours detected — place them visibly in header/footer.",
    });

    const hasActionCta = crawl.pages.some((p) => p.telLinks.length > 0) || /reservier|tisch|termin|buch|anfrage|book|reserve|appointment/i.test(combined);
    criteria.push({
      id: "dyn-local-cta",
      title: isDe ? "Sofort-Kontakt: Klick-to-Call oder Reservierung" : "Instant action: Tap-to-Call or booking/reservation",
      status: hasActionCta ? "pass" : "fail",
      impact: "high",
      pointsDelta: hasActionCta ? 0 : -6,
      detail: hasActionCta
        ? isDe ? "Direkter Anruf-Link (tel:) oder Reservierungs-/Termin-CTA vorhanden." : "Direct tap-to-call (tel:) or booking/reservation CTA detected."
        : isDe ? "Kein klickbarer Anruf- oder Reservierungs-Button gefunden." : "No tap-to-call or booking/reservation button found.",
    });
  } else if (profile.siteType === "ecommerce_high_traffic") {
    const hasShopLegal = /agb|allgemeine\s*geschäftsbedingungen|widerruf|versand|lieferung|terms|returns|shipping/i.test(combined);
    criteria.push({
      id: "dyn-ecom-legal",
      title: isDe ? "AGB, Widerrufsrecht & Versandinfos auffindbar" : "Terms, returns & shipping info visible",
      status: hasShopLegal ? "pass" : "fail",
      impact: "high",
      pointsDelta: hasShopLegal ? 0 : -8,
      detail: hasShopLegal
        ? isDe ? "Verweise auf AGB, Widerruf oder Versandbedingungen gefunden." : "References to terms, returns, or shipping detected."
        : isDe ? "Für Online-Shops im DACH-Raum sind AGB, Widerruf & Versandkosten Pflicht." : "Terms, withdrawal rights, and shipping info are mandatory for DACH e-commerce.",
    });

    const httpsOk = crawl.rootUrl.startsWith("https://") && !crawl.httpsBroken;
    criteria.push({
      id: "dyn-ecom-https",
      title: isDe ? "HTTPS & sichere Checkout-Grundlage" : "HTTPS & secure checkout foundation",
      status: httpsOk ? "pass" : "fail",
      impact: "high",
      pointsDelta: httpsOk ? 0 : -10,
      detail: httpsOk
        ? isDe ? "Website ist sauber über HTTPS erreichbar." : "Website is cleanly served over HTTPS."
        : isDe ? "HTTPS-Problem erkannt — für Shops und Kundendaten kritisch." : "HTTPS issue detected — critical for shops and customer data.",
    });

    const hasSupport = contacts.emails.length > 0 || contacts.phones.length > 0 || Boolean(contacts.contactPageUrl);
    criteria.push({
      id: "dyn-ecom-support",
      title: isDe ? "Kundensupport & Rückfrage-Kontakt klar erkennbar" : "Customer support contact clearly reachable",
      status: hasSupport ? "pass" : "warn",
      impact: "medium",
      pointsDelta: hasSupport ? 0 : -5,
      detail: hasSupport
        ? isDe ? "E-Mail, Telefon oder Support-Kontaktseite gefunden." : "Support email, phone, or contact page found."
        : isDe ? "Sichtbare Support-E-Mail oder Hotline stärkt das Kaufvertrauen." : "Visible support email or phone boosts checkout trust.",
    });
  } else {
    // corporate_saas
    const hasValueProp = Boolean(home?.h1s.length && home.metaDescription.length >= 40);
    criteria.push({
      id: "dyn-b2b-valueprop",
      title: isDe ? "Klares B2B-Leistungs- & Wertversprechen" : "Clear B2B value proposition",
      status: hasValueProp ? "pass" : "warn",
      impact: "medium",
      pointsDelta: hasValueProp ? 0 : -5,
      detail: hasValueProp
        ? isDe ? "Klare Hauptüberschrift (H1) und Meta-Beschreibung vorhanden." : "Clear main headline (H1) and meta description present."
        : isDe ? "Schärfe H1 und Meta-Beschreibung auf Nutzen und Zielgruppe." : "Sharpen H1 and meta description around value and target audience.",
    });

    const hasTrustProof = /referenz|kunden|case\s*stud|partner|zertifizier|team|über\s*uns|about\s*us|bewertung/i.test(combined);
    criteria.push({
      id: "dyn-b2b-trust",
      title: isDe ? "Vertrauenssignale (Referenzen, Team oder Cases)" : "Trust signals (references, team, or case studies)",
      status: hasTrustProof ? "pass" : "warn",
      impact: "medium",
      pointsDelta: hasTrustProof ? 0 : -4,
      detail: hasTrustProof
        ? isDe ? "Hinweise auf Referenzen, Kunden oder Team gefunden." : "References, clients, or team sections detected."
        : isDe ? "Referenzen, Kundenlogos oder Team-Infos erhöhen die B2B-Conversion deutlich." : "Client logos, case studies, or team info improve B2B conversion.",
    });

    const hasLeadCta = contacts.emails.length > 0 || contacts.phones.length > 0 || /demo|termin|anfrage|kontakt|contact|beratung/i.test(combined);
    criteria.push({
      id: "dyn-b2b-cta",
      title: isDe ? "Kontakt-CTA oder Erstgespräch auffindbar" : "Contact CTA or discovery call visible",
      status: hasLeadCta ? "pass" : "fail",
      impact: "high",
      pointsDelta: hasLeadCta ? 0 : -7,
      detail: hasLeadCta
        ? isDe ? "Klare Kontakt- oder Anfrage-Möglichkeit vorhanden." : "Clear contact or inquiry path present."
        : isDe ? "Keine klare Anfrage-/Kontaktmöglichkeit für Interessenten gefunden." : "No clear inquiry or contact path found for prospects.",
    });
  }

  const share = 100 / Math.max(1, criteria.length);
  const raw = criteria.reduce((sum, c) => {
    if (c.status === "pass") return sum + share;
    if (c.status === "warn") return sum + share * 0.55;
    return sum + share * 0.1;
  }, 0);

  return { criteria, score: clamp(raw) };
}

export interface AdaptiveScoringOutput {
  weights: Record<IssueCategory, number> & { dynamic: number };
  scoreBreakdown: ScoreBreakdownItem[];
  overallScore: number;
}

/**
 * Computes transparent, adaptive category weights (always summing to 100%) and
 * deterministic overallScore = Math.round(sum(weightedContribution)).
 */
export function computeAdaptiveBreakdown(
  profile: SiteProfile,
  rawScores: Record<IssueCategory, number>,
  hasMapsData: boolean,
  dynamicScore: number,
  lang: AppLang = "de"
): AdaptiveScoringOutput {
  const isDe = lang === "de";

  let w: Record<IssueCategory, number> & { dynamic: number };
  if (profile.siteType === "personal_portfolio") {
    w = { dach: 20, maps: 0, seo: 25, a11y: 30, dynamic: 25 };
  } else if (profile.siteType === "ecommerce_high_traffic") {
    w = hasMapsData
      ? { dach: 30, maps: 10, seo: 15, a11y: 25, dynamic: 20 }
      : { dach: 30, maps: 0, seo: 15, a11y: 30, dynamic: 25 };
  } else if (profile.siteType === "corporate_saas") {
    w = hasMapsData
      ? { dach: 25, maps: 10, seo: 25, a11y: 25, dynamic: 15 }
      : { dach: 25, maps: 0, seo: 25, a11y: 30, dynamic: 20 };
  } else {
    // local_business
    w = { dach: 25, maps: 25, seo: 15, a11y: 25, dynamic: 10 };
  }

  const contrib = (raw: number, weight: number) =>
    weight === 0 ? 0 : Number(((clamp(raw) * weight) / 100).toFixed(1));

  const mapsReason =
    w.maps === 0
      ? isDe
        ? `Nicht relevant für ${profile.siteTypeLabel} — mit 0 % gewichtet, kein Punktabzug.`
        : `Not applicable for ${profile.siteTypeLabel} — weighted at 0%, no penalty.`
      : hasMapsData
        ? isDe
          ? "Live-/Abgleich-Daten mit Website verglichen (NAP-Konsistenz)."
          : "Compared listing data against website (NAP consistency)."
        : isDe
          ? "Kein Maps-Eintrag geladen — neutraler Basiswert."
          : "No Maps listing loaded — neutral baseline.";

  const dynamicLabel =
    profile.siteType === "personal_portfolio"
      ? isDe ? "Portfolio- & Klarheits-Kriterien (dynamisch)" : "Portfolio & Clarity Criteria (dynamic)"
      : profile.siteType === "ecommerce_high_traffic"
        ? isDe ? "Shop-Vertrauen & Checkout-Kriterien (dynamisch)" : "Shop Trust & Checkout Criteria (dynamic)"
        : profile.siteType === "corporate_saas"
          ? isDe ? "B2B- & Conversion-Kriterien (dynamisch)" : "B2B & Conversion Criteria (dynamic)"
          : isDe ? "Branchen-Kriterien (dynamisch)" : "Branch-Specific Criteria (dynamic)";

  const scoreBreakdown: ScoreBreakdownItem[] = [
    {
      key: "dach",
      label: isDe ? "Recht & Vertrauen (Impressum/DSGVO)" : "Legal & Trust (Imprint/GDPR)",
      weightPercent: w.dach,
      rawScore: clamp(rawScores.dach),
      weightedContribution: contrib(rawScores.dach, w.dach),
      status: "active",
      reason:
        profile.siteType === "ecommerce_high_traffic"
          ? isDe ? "Erhöhtes Gewicht (30 %) wegen Shop- & DSGVO-Haftung." : "Elevated weight (30%) due to shop & GDPR exposure."
          : profile.siteType === "personal_portfolio"
            ? isDe ? "Reduziertes Gewicht (20 %) für persönliche Seite." : "Reduced weight (20%) for personal site."
            : isDe ? "Impressum, Datenschutz, Pflichtangaben & Tracker-Hygiene." : "Imprint, privacy policy, legal details & tracker hygiene.",
    },
    {
      key: "maps",
      label: isDe ? "Google Maps Abgleich" : "Google Maps Match",
      weightPercent: w.maps,
      rawScore: w.maps === 0 ? 100 : clamp(rawScores.maps),
      weightedContribution: contrib(rawScores.maps, w.maps),
      status: w.maps === 0 ? "not_applicable" : "active",
      reason: mapsReason,
    },
    {
      key: "seo",
      label: isDe ? "Google- & KI-Sichtbarkeit" : "Google & AI Visibility",
      weightPercent: w.seo,
      rawScore: clamp(rawScores.seo),
      weightedContribution: contrib(rawScores.seo, w.seo),
      status: "active",
      reason: isDe ? "Titel, Meta-Beschreibung, Überschriften, Schema.org & HTTPS." : "Title, meta description, headings, Schema.org & HTTPS.",
    },
    {
      key: "a11y",
      label: isDe ? "Mobil, Technik & Bedienbarkeit" : "Mobile, Tech & Usability",
      weightPercent: w.a11y,
      rawScore: clamp(rawScores.a11y),
      weightedContribution: contrib(rawScores.a11y, w.a11y),
      status: "active",
      reason: isDe ? "Viewport, Ladegewicht, Formulare, Alt-Texte & Klick-to-Call." : "Viewport, page weight, forms, alt texts & tap-to-call.",
    },
    {
      key: "dynamic",
      label: dynamicLabel,
      weightPercent: w.dynamic,
      rawScore: clamp(dynamicScore),
      weightedContribution: contrib(dynamicScore, w.dynamic),
      status: "dynamic",
      reason: isDe
        ? `Vom Agenten dynamisch für „${profile.industryHint}“ abgeleitet.`
        : `Dynamically derived by the agent for "${profile.industryHint}".`,
    },
  ];

  const overallScore = clamp(
    Math.round(scoreBreakdown.reduce((acc, item) => acc + item.weightedContribution, 0))
  );

  return { weights: w, scoreBreakdown, overallScore };
}

/**
 * Assigns a transparent, proportional pointDeduction (in overall score points) to every issue.
 * Issues in categories with weightPercent === 0 get filtered out (not penalized).
 */
export function applyIssuePointDeductions(
  issues: AuditIssue[],
  weights: Record<IssueCategory, number>
): AuditIssue[] {
  const baseBySeverity: Record<AuditIssue["severity"], number> = {
    critical: 28,
    high: 16,
    medium: 9,
  };

  return issues
    .filter((iss) => (weights[iss.category] ?? 0) > 0 || iss.id.startsWith("site-"))
    .map((iss) => {
      const catWeight = weights[iss.category] ?? 20;
      const rawDeduction = baseBySeverity[iss.severity] ?? 10;
      const scaled = Math.max(1, Math.round((rawDeduction * catWeight) / 100));
      return {
        ...iss,
        pointDeduction: scaled,
      };
    });
}
