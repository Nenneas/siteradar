import {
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
  "Automated technical & DACH compliance signal check — not formal legal advice (keine Rechtsberatung). Verify Impressum (§ 5 ECG / § 25 MedienG / § 5 DDG) and GDPR disclosures with qualified counsel.";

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
    "hairSalon",
    "dentist",
    "physician",
    "barorpub",
    "hotel",
    "professionalservice",
    "autorepair",
    "healthandbeautybusiness",
    "foodestablishment",
  ].map((s) => s.toLowerCase());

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

export function runAudit(crawl: CrawlResult, maps: MapsListing): AuditResult {
  const pages = crawl.pages;
  const home = pages[0];
  const allText = pages.map((p) => p.fullText).join(" \n ");
  const issues: AuditIssue[] = [];
  const extractedNap = extractSiteNap(pages);

  // =========================================================================
  // 1. DACH Legal & Trust (30%)
  // =========================================================================
  let dachScore = 100;
  const dachPassed: string[] = [];

  const impressumPage = pages.find((p) => p.role === "impressum");
  const datenschutzPage = pages.find((p) => p.role === "datenschutz");
  const hasImpressumLink = home.links.some((l) => /impressum|imprint|offenlegung/i.test(`${l.href} ${l.text}`));
  const hasDatenschutzLink = home.links.some((l) => /datenschutz|privacy|dsgvo|gdpr/i.test(`${l.href} ${l.text}`));

  if (impressumPage && impressumPage.statusCode < 400) {
    dachPassed.push(`Reachable Impressum page (${impressumPage.url})`);
  } else if (hasImpressumLink) {
    dachScore -= 18;
    issues.push({
      id: "dach-impressum-unreachable",
      category: "dach",
      severity: "critical",
      title: "Impressum link found, but page could not be verified",
      explanation: "Homepage links to an Impressum, yet the target page returned an error or was unreachable during crawl.",
      impact: "Austrian (§ 5 ECG / § 25 MedienG) and German (§ 5 DDG) sites require an easily accessible, working Impressum.",
    });
  } else {
    dachScore -= 35;
    issues.push({
      id: "dach-no-impressum",
      category: "dach",
      severity: "critical",
      title: "Missing Impressum link on homepage",
      explanation: "No Impressum / legal disclosure link was found on the homepage or standard /impressum path.",
      impact: "High Abmahnung / regulatory risk in DACH and hurts local user trust.",
    });
  }

  if (datenschutzPage && datenschutzPage.statusCode < 400) {
    dachPassed.push(`Reachable Datenschutzerklärung (${datenschutzPage.url})`);
  } else if (hasDatenschutzLink) {
    dachScore -= 14;
    issues.push({
      id: "dach-privacy-unreachable",
      category: "dach",
      severity: "high",
      title: "Privacy / Datenschutz link unreachable",
      explanation: "A Datenschutz link exists, but the destination page could not be fetched cleanly.",
      impact: "GDPR (DSGVO Art. 13) requires an accessible privacy policy on every commercial website.",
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
    });
  }

  const legalScopeText = (impressumPage?.fullText || "") + " " + allText;
  const hasAddress = Boolean(extractedNap.address);
  const hasContactEmailOrPhone = Boolean(extractedNap.email || extractedNap.phone);
  const hasUidOrFb = Boolean(extractedNap.uidNumber || extractedNap.firmenbuch);
  const hasOwnerOrCompany = /\b(?:GmbH|OG|KG|e\.U\.|AG|UG|Einzelunternehmen|Inhaber|Geschäftsführer|Medieninhaber)\b/i.test(
    legalScopeText
  );

  if (hasAddress) dachPassed.push(`Physical street/postal address detected (${extractedNap.address})`);
  else {
    dachScore -= 12;
    issues.push({
      id: "dach-missing-address",
      category: "dach",
      severity: "high",
      title: "No physical DACH postal address detected",
      explanation: "Could not detect a street address or postal code (e.g. 1020 Wien) across crawled pages.",
      impact: "Required for DACH Impressum and critical for local Google ranking.",
    });
  }

  if (hasContactEmailOrPhone) {
    dachPassed.push("Direct contact details (email/phone) present");
  } else {
    dachScore -= 10;
    issues.push({
      id: "dach-missing-contact",
      category: "dach",
      severity: "high",
      title: "Missing direct contact email or phone number",
      explanation: "No email address or phone number was detected on the homepage or Impressum.",
      impact: "§ 5 ECG / § 5 DDG requires rapid electronic contact details, and visitors cannot reach the business.",
    });
  }

  if (hasUidOrFb || hasOwnerOrCompany) {
    dachPassed.push(
      [
        extractedNap.uidNumber ? `UID ${extractedNap.uidNumber}` : null,
        extractedNap.firmenbuch ? extractedNap.firmenbuch : null,
        hasOwnerOrCompany ? "Legal entity / Medieninhaber signal" : null,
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
      evidence: "fonts.googleapis.com / fonts.gstatic.com detected in HTML",
    });
  } else {
    dachPassed.push("No remote Google Fonts CDN detected");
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
      evidence: trackers.join(", "),
    });
  }

  dachScore = clamp(dachScore);

  // =========================================================================
  // 2. Google Maps vs. Website Consistency (25%)
  // =========================================================================
  const napDiff: NapDiffRow[] = [];
  const mapsPassed: string[] = [];
  let mapsScore = 100;

  const hasMapsData = maps.status !== "skipped" && Boolean(maps.name || maps.address || maps.phone || maps.hours || maps.website);

  if (!hasMapsData) {
    mapsScore = 65; // Neutral baseline when Maps lookup was skipped
    napDiff.push(
      {
        field: "Name",
        mapsValue: null,
        websiteValue: extractedNap.name,
        status: "unavailable",
        detail: "Google Maps data not loaded — configure APIFY_TOKEN or enter Maps details manually.",
      },
      {
        field: "Address",
        mapsValue: null,
        websiteValue: extractedNap.address,
        status: "unavailable",
        detail: "Google Maps data not loaded.",
      },
      {
        field: "Phone",
        mapsValue: null,
        websiteValue: extractedNap.phone,
        status: "unavailable",
        detail: "Google Maps data not loaded.",
      },
      {
        field: "Opening Hours",
        mapsValue: null,
        websiteValue: extractedNap.hours,
        status: "unavailable",
        detail: "Google Maps data not loaded.",
      },
      {
        field: "Website",
        mapsValue: null,
        websiteValue: home.url,
        status: "unavailable",
        detail: "Google Maps data not loaded.",
      }
    );
  } else {
    // Name check
    if (maps.name && extractedNap.name) {
      const overlap = tokenOverlap(maps.name, `${extractedNap.name} ${home.title} ${home.h1s.join(" ")}`);
      if (overlap >= 0.5) {
        napDiff.push({
          field: "Name",
          mapsValue: maps.name,
          websiteValue: extractedNap.name,
          status: "match",
          detail: "Business name is consistent between Google Maps and website.",
        });
        mapsPassed.push("Business name matches Google Maps");
      } else {
        mapsScore -= 15;
        napDiff.push({
          field: "Name",
          mapsValue: maps.name,
          websiteValue: extractedNap.name,
          status: "mismatch",
          detail: "Website title/brand differs noticeably from the Google Maps listing name.",
        });
        issues.push({
          id: "maps-name-mismatch",
          category: "maps",
          severity: "medium",
          title: "Business name differs between Google Maps and website",
          explanation: `Google Maps lists "${maps.name}", while the site header/title shows "${extractedNap.name}".`,
          impact: "Consistent branding strengthens local pack trust and AI entity resolution.",
        });
      }
    } else {
      napDiff.push({
        field: "Name",
        mapsValue: maps.name || null,
        websiteValue: extractedNap.name,
        status: maps.name ? "missing_on_site" : "missing_on_maps",
        detail: maps.name ? "Could not extract a clear brand name from website." : "No name returned from Maps.",
      });
    }

    // Address check
    if (maps.address && extractedNap.address) {
      const overlap = tokenOverlap(maps.address, allText);
      if (overlap >= 0.5) {
        napDiff.push({
          field: "Address",
          mapsValue: maps.address,
          websiteValue: extractedNap.address,
          status: "match",
          detail: "Street/postal address matches Google Maps.",
        });
        mapsPassed.push("Address matches Google Maps");
      } else {
        mapsScore -= 25;
        napDiff.push({
          field: "Address",
          mapsValue: maps.address,
          websiteValue: extractedNap.address,
          status: "mismatch",
          detail: "Website address does not match the Google Maps listing.",
        });
        issues.push({
          id: "maps-address-mismatch",
          category: "maps",
          severity: "critical",
          title: "Address mismatch between Google Maps and website",
          explanation: `Google Maps shows "${maps.address}", whereas the website shows "${extractedNap.address}".`,
          impact: "NAP inconsistencies confuse Google Local Search and send walk-in customers to the wrong door.",
        });
      }
    } else if (maps.address && !extractedNap.address) {
      mapsScore -= 22;
      napDiff.push({
        field: "Address",
        mapsValue: maps.address,
        websiteValue: null,
        status: "missing_on_site",
        detail: "Address is on Google Maps but was not found on the crawled website pages.",
      });
      issues.push({
        id: "maps-address-missing-site",
        category: "maps",
        severity: "high",
        title: "Google Maps address missing from website",
        explanation: `Google Maps lists "${maps.address}", but no matching address was found on the website.`,
        impact: "Add the exact Maps address to the footer, Kontakt page, and LocalBusiness JSON-LD.",
      });
    } else {
      napDiff.push({
        field: "Address",
        mapsValue: null,
        websiteValue: extractedNap.address,
        status: "missing_on_maps",
        detail: "No address provided on Google Maps listing.",
      });
    }

    // Phone check
    const allSitePhones = Array.from(new Set(pages.flatMap((p) => [...p.telLinks, ...p.phonesFound])));
    if (maps.phone) {
      const mapsDigits = normalizePhoneDigits(maps.phone);
      const matchingSitePhone = allSitePhones.find((p) => {
        const d = normalizePhoneDigits(p);
        return d === mapsDigits || d.endsWith(mapsDigits.slice(-7)) || mapsDigits.endsWith(d.slice(-7));
      });
      if (matchingSitePhone) {
        napDiff.push({
          field: "Phone",
          mapsValue: maps.phone,
          websiteValue: matchingSitePhone,
          status: "match",
          detail: "Normalized phone number matches Google Maps.",
        });
        mapsPassed.push("Phone number matches Google Maps");
      } else if (allSitePhones.length > 0) {
        mapsScore -= 25;
        napDiff.push({
          field: "Phone",
          mapsValue: maps.phone,
          websiteValue: allSitePhones[0],
          status: "mismatch",
          detail: "Phone number on website does not match the Google Maps number.",
        });
        issues.push({
          id: "maps-phone-mismatch",
          category: "maps",
          severity: "critical",
          title: "Phone number mismatch between Google Maps and website",
          explanation: `Google Maps lists "${maps.phone}", while the website displays "${allSitePhones[0]}".`,
          impact: "Mismatched phone numbers cause missed calls and hurt local SEO consistency.",
        });
      } else {
        mapsScore -= 20;
        napDiff.push({
          field: "Phone",
          mapsValue: maps.phone,
          websiteValue: null,
          status: "missing_on_site",
          detail: "Phone number is on Google Maps but missing on the website.",
        });
        issues.push({
          id: "maps-phone-missing-site",
          category: "maps",
          severity: "high",
          title: "Google Maps phone number missing from website",
          explanation: `Google Maps lists "${maps.phone}", but no phone number was found on the website.`,
          impact: "Mobile visitors expect a 1-tap tel: link matching Google Maps.",
        });
      }
    } else {
      napDiff.push({
        field: "Phone",
        mapsValue: null,
        websiteValue: extractedNap.phone,
        status: "missing_on_maps",
        detail: "No phone number returned from Google Maps.",
      });
    }

    // Opening Hours check
    if (maps.hours) {
      if (extractedNap.hours) {
        napDiff.push({
          field: "Opening Hours",
          mapsValue: maps.hours,
          websiteValue: extractedNap.hours,
          status: "match",
          detail: "Opening hours detected on both Google Maps and website (verify exact seasonal hours).",
        });
        mapsPassed.push("Opening hours published on website");
      } else {
        mapsScore -= 15;
        napDiff.push({
          field: "Opening Hours",
          mapsValue: maps.hours,
          websiteValue: null,
          status: "missing_on_site",
          detail: "Google Maps lists opening hours, but no structured hours were found on the website.",
        });
        issues.push({
          id: "maps-hours-missing-site",
          category: "maps",
          severity: "medium",
          title: "Opening hours missing on website",
          explanation: `Google Maps publishes "${maps.hours}", yet no opening hours pattern was found on the website.`,
          impact: "Publishing matching hours in HTML and LocalBusiness JSON-LD prevents lost foot traffic.",
        });
      }
    } else {
      napDiff.push({
        field: "Opening Hours",
        mapsValue: null,
        websiteValue: extractedNap.hours,
        status: "missing_on_maps",
        detail: "No opening hours returned from Google Maps.",
      });
    }

    // Website URL check
    if (maps.website) {
      const mapsHost = normalizeHost(maps.website);
      const siteHost = normalizeHost(home.url);
      if (mapsHost === siteHost) {
        napDiff.push({
          field: "Website",
          mapsValue: maps.website,
          websiteValue: home.url,
          status: "match",
          detail: "Google Maps links to the exact same domain.",
        });
        mapsPassed.push("Website domain matches Google Maps");
      } else {
        mapsScore -= 18;
        napDiff.push({
          field: "Website",
          mapsValue: maps.website,
          websiteValue: home.url,
          status: "mismatch",
          detail: `Google Maps points to ${mapsHost} instead of ${siteHost}.`,
        });
        issues.push({
          id: "maps-website-mismatch",
          category: "maps",
          severity: "high",
          title: "Website domain mismatch on Google Maps",
          explanation: `Google Maps links to "${maps.website}", while the audited site is "${home.url}".`,
          impact: "Update your Google Business Profile URL so Maps traffic reaches the right site.",
        });
      }
    } else {
      napDiff.push({
        field: "Website",
        mapsValue: null,
        websiteValue: home.url,
        status: "missing_on_maps",
        detail: "Google Maps listing has no website URL set.",
      });
    }
  }

  mapsScore = clamp(mapsScore);

  // =========================================================================
  // 3. Local SEO & AI-Search Readiness (25%)
  // =========================================================================
  let seoScore = 100;
  const seoPassed: string[] = [];

  if (home.title && home.title.length >= 15 && home.title.length <= 68) {
    seoPassed.push(`Good <title> length (${home.title.length} chars)`);
  } else if (!home.title) {
    seoScore -= 18;
    issues.push({
      id: "seo-missing-title",
      category: "seo",
      severity: "critical",
      title: "Missing <title> tag on homepage",
      explanation: "The homepage has no HTML title element.",
      impact: "Title is the single strongest on-page signal for Google and AI search snippets.",
    });
  } else {
    seoScore -= 8;
    issues.push({
      id: "seo-title-length",
      category: "seo",
      severity: "medium",
      title: `Homepage <title> length suboptimal (${home.title.length} chars)`,
      explanation: `Current title "${home.title}" is outside the ideal 25–65 character window.`,
      impact: "Include primary service + city/district (e.g. '1020 Wien') for better local CTR.",
    });
  }

  if (home.metaDescription && home.metaDescription.length >= 60 && home.metaDescription.length <= 165) {
    seoPassed.push(`Meta description present (${home.metaDescription.length} chars)`);
  } else if (!home.metaDescription) {
    seoScore -= 14;
    issues.push({
      id: "seo-missing-meta-desc",
      category: "seo",
      severity: "high",
      title: "Missing meta description",
      explanation: "No <meta name=\"description\"> tag was found on the homepage.",
      impact: "Search engines will auto-excerpt random page text instead of a compelling local pitch.",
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
    });
  }

  if (home.h1s.length === 1) {
    seoPassed.push(`Single clear <h1>: "${home.h1s[0].slice(0, 50)}"`);
  } else if (home.h1s.length === 0) {
    seoScore -= 12;
    issues.push({
      id: "seo-missing-h1",
      category: "seo",
      severity: "high",
      title: "Missing <h1> heading on homepage",
      explanation: "No <h1> element was found on the homepage.",
      impact: "Hurts both semantic accessibility and search relevance.",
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
    });
  }

  if (home.canonical) {
    seoPassed.push("Canonical URL tag present");
  } else {
    seoScore -= 8;
    issues.push({
      id: "seo-missing-canonical",
      category: "seo",
      severity: "medium",
      title: "Missing canonical URL (<link rel=\"canonical\">)",
      explanation: "No canonical link tag was found on the homepage.",
      impact: "Prevents duplicate www/non-www or query-parameter indexing.",
    });
  }

  if (hasLocalBusinessSchema(pages)) {
    seoPassed.push("LocalBusiness JSON-LD structured data detected");
  } else {
    seoScore -= 20;
    issues.push({
      id: "seo-missing-localbusiness-jsonld",
      category: "seo",
      severity: "high",
      title: "Missing LocalBusiness JSON-LD structured data",
      explanation: "No Schema.org LocalBusiness (or subtype) JSON-LD block was found.",
      impact: "Crucial for Google Rich Results and AI search assistants (Grok, ChatGPT, Perplexity) to cite your hours, address, and phone.",
    });
  }

  const anyTelLink = pages.some((p) => p.telLinks.length > 0);
  if (anyTelLink) {
    seoPassed.push("Clickable tel: mobile call CTA present");
  } else {
    seoScore -= 12;
    issues.push({
      id: "seo-missing-tel-cta",
      category: "seo",
      severity: "high",
      title: "No clickable tel: call link found",
      explanation: "No <a href=\"tel:...\"> link was detected across crawled pages.",
      impact: "Over 65% of local SME searches happen on mobile; missing 1-tap calling directly loses leads.",
    });
  }

  if (home.viewport) {
    seoPassed.push("Mobile viewport meta tag present");
  } else {
    seoScore -= 12;
    issues.push({
      id: "seo-missing-viewport",
      category: "seo",
      severity: "critical",
      title: "Missing mobile viewport meta tag",
      explanation: "No <meta name=\"viewport\"> tag found on homepage.",
      impact: "Site will render zoomed-out on phones and fail Google mobile-first indexing.",
    });
  }

  if (home.ogTags["og:title"] && home.ogTags["og:description"]) {
    seoPassed.push("Open Graph tags (og:title, og:description) present");
  } else {
    seoScore -= 6;
    issues.push({
      id: "seo-missing-og",
      category: "seo",
      severity: "medium",
      title: "Incomplete Open Graph social preview tags",
      explanation: "Missing og:title and/or og:description tags.",
      impact: "Links shared on WhatsApp, LinkedIn, or X will lack a clean preview card.",
    });
  }

  seoScore = clamp(seoScore);

  // =========================================================================
  // 4. Accessibility & Performance Hints (20%)
  // =========================================================================
  let a11yScore = 100;
  const a11yPassed: string[] = [];

  if (home.lang) {
    a11yPassed.push(`HTML lang attribute set ("${home.lang}")`);
  } else {
    a11yScore -= 10;
    issues.push({
      id: "a11y-missing-lang",
      category: "a11y",
      severity: "medium",
      title: "Missing <html lang> attribute",
      explanation: "The root <html> element has no lang attribute (e.g. lang=\"de-AT\").",
      impact: "Screen readers and translation tools rely on lang for pronunciation.",
    });
  }

  const totalImgs = pages.reduce((acc, p) => acc + p.imagesTotal, 0);
  const altImgs = pages.reduce((acc, p) => acc + p.imagesWithAlt, 0);
  if (totalImgs > 0) {
    const altPct = Math.round((altImgs / totalImgs) * 100);
    if (altPct >= 90) {
      a11yPassed.push(`Strong image alt coverage (${altImgs}/${totalImgs}, ${altPct}%)`);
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
      });
    }
  } else {
    a11yPassed.push("No unlabeled <img> elements found");
  }

  const totalInputs = pages.reduce((acc, p) => acc + p.inputsTotal, 0);
  const labeledInputs = pages.reduce((acc, p) => acc + p.inputsWithLabel, 0);
  if (totalInputs > 0) {
    if (labeledInputs === totalInputs) {
      a11yPassed.push(`All ${totalInputs} form inputs have accessible labels`);
    } else {
      a11yScore -= 14;
      issues.push({
        id: "a11y-unlabeled-inputs",
        category: "a11y",
        severity: "high",
        title: `${totalInputs - labeledInputs} form inputs missing accessible labels`,
        explanation: "Contact or search inputs lack <label for> or aria-label attributes.",
        impact: "Makes contact forms hard to use with assistive tech and mobile autofill.",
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
    });
  } else {
    a11yPassed.push("No empty/broken placeholder links detected");
  }

  const htmlKb = Math.round(home.htmlBytes / 1024);
  if (htmlKb <= 150) {
    a11yPassed.push(`Lean homepage HTML payload (${htmlKb} KB)`);
  } else {
    a11yScore -= htmlKb > 350 ? 18 : 10;
    issues.push({
      id: "perf-large-html",
      category: "a11y",
      severity: htmlKb > 350 ? "high" : "medium",
      title: `Heavy homepage HTML payload (${htmlKb} KB)`,
      explanation: "Large inline HTML/CSS slows down initial mobile rendering.",
      impact: "Trim unused inline styles/scripts to improve Largest Contentful Paint (LCP).",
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
    });
  } else {
    a11yPassed.push(`Minimal render-blocking head scripts (${home.renderBlockingScripts})`);
  }

  a11yScore = clamp(a11yScore);

  // =========================================================================
  // Weighted Overall Score
  // =========================================================================
  const categories: CategoryScore[] = [
    {
      key: "dach",
      label: "DACH Legal & Trust",
      weight: 30,
      score: dachScore,
      summary: "Impressum, Datenschutz (DSGVO), legal IDs, and remote font/tracker hygiene.",
      passedChecks: dachPassed,
    },
    {
      key: "maps",
      label: "Google Maps Consistency",
      weight: 25,
      score: mapsScore,
      summary: hasMapsData
        ? `Cross-checked website against Google Maps (${maps.status}).`
        : "Maps lookup skipped — neutral baseline applied.",
      passedChecks: mapsPassed,
    },
    {
      key: "seo",
      label: "Local SEO & AI-Search",
      weight: 25,
      score: seoScore,
      summary: "Title, meta, H1, canonical, LocalBusiness JSON-LD, mobile tel: CTA, and Open Graph.",
      passedChecks: seoPassed,
    },
    {
      key: "a11y",
      label: "Accessibility & Speed Hints",
      weight: 20,
      score: a11yScore,
      summary: "Alt text, form labels, HTML lang, empty links, payload size, and blocking scripts.",
      passedChecks: a11yPassed,
    },
  ];

  const overallScore = clamp(
    categories.reduce((acc, c) => acc + (c.score * c.weight) / 100, 0)
  );

  // Sort issues by severity
  const sevRank: Record<string, number> = { critical: 0, high: 1, medium: 2 };
  issues.sort((a, b) => sevRank[a.severity] - sevRank[b.severity]);

  return {
    overallScore,
    grade: computeGrade(overallScore),
    categories,
    issues,
    napDiff,
    dachDisclaimer: DACH_DISCLAIMER,
    extractedNap,
  };
}
