import { ManualMapsInput, MapsListing } from "./types";

interface ApifyPlaceItem {
  title?: string;
  address?: string;
  phone?: string;
  phoneUnformatted?: string;
  website?: string;
  totalScore?: number;
  reviewsCount?: number;
  categories?: string[];
  categoryName?: string;
  openingHours?: Array<{ day?: string; hours?: string }>;
  url?: string;
}

function formatOpeningHours(hours?: Array<{ day?: string; hours?: string }>): string | undefined {
  if (!hours || !hours.length) return undefined;
  return hours
    .map((h) => `${h.day || ""}: ${h.hours || ""}`.trim())
    .filter(Boolean)
    .slice(0, 7)
    .join(" | ");
}

function hasManualData(manual?: ManualMapsInput): boolean {
  if (!manual) return false;
  return Boolean(
    manual.name?.trim() ||
      manual.address?.trim() ||
      manual.phone?.trim() ||
      manual.hours?.trim() ||
      manual.website?.trim()
  );
}

export async function lookupGoogleMaps(params: {
  businessName?: string;
  city?: string;
  websiteUrl: string;
  manualMaps?: ManualMapsInput;
  demoFallback?: ManualMapsInput;
  /** Demo mode: prefer the preset snapshot instead of a live (slow) Apify lookup. */
  preferDemoFallback?: boolean;
}): Promise<MapsListing> {
  const { businessName, city, websiteUrl, manualMaps, demoFallback } = params;
  const host = (() => {
    try {
      return new URL(websiteUrl).hostname.replace(/^www\./, "");
    } catch {
      return websiteUrl;
    }
  })();

  const query = [businessName?.trim() || host, city?.trim()].filter(Boolean).join(" ").trim();

  // 1. If user explicitly supplied manual Google Maps data in the UI, use it directly
  if (hasManualData(manualMaps)) {
    return {
      status: "manual",
      provider: "manual-input",
      query,
      note: "Using Google Maps listing details supplied in the UI for live NAP cross-check.",
      name: manualMaps?.name?.trim() || businessName?.trim(),
      address: manualMaps?.address?.trim(),
      phone: manualMaps?.phone?.trim(),
      hours: manualMaps?.hours?.trim(),
      website: manualMaps?.website?.trim() || websiteUrl,
      rating: manualMaps?.rating,
      reviewCount: manualMaps?.reviewCount,
      categories: manualMaps?.category ? [manualMaps.category] : undefined,
    };
  }

  // 1b. Demo mode with a known preset snapshot: skip the live Apify call for a fast, stable demo
  if (params.preferDemoFallback && hasManualData(demoFallback)) {
    return {
      status: "demo-mock",
      provider: "demo-preset",
      query,
      note: "Demo mode — using preset Google Maps snapshot for a fast, stable NAP cross-check.",
      name: demoFallback?.name,
      address: demoFallback?.address,
      phone: demoFallback?.phone,
      hours: demoFallback?.hours,
      website: demoFallback?.website,
      rating: demoFallback?.rating,
      reviewCount: demoFallback?.reviewCount,
      categories: demoFallback?.category ? [demoFallback.category] : undefined,
    };
  }

  // 2. Try live Apify Google Maps actor when APIFY_TOKEN is configured
  const token = process.env.APIFY_TOKEN?.trim();
  if (token && query) {
    try {
      const endpoint = `https://api.apify.com/v2/acts/compass~crawler-google-places/run-sync-get-dataset-items?token=${encodeURIComponent(token)}&timeout=25`;
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          searchStringsArray: [query],
          maxCrawledPlacesPerSearch: 2,
          language: "de",
          deeperCityScrape: false,
        }),
        signal: AbortSignal.timeout(26000),
      });

      if (res.ok) {
        const items = (await res.json()) as ApifyPlaceItem[];
        if (Array.isArray(items) && items.length > 0) {
          const match =
            items.find((p) => p.website && p.website.toLowerCase().includes(host.toLowerCase())) ||
            items[0];
          return {
            status: "live",
            provider: "apify-google-maps",
            query,
            name: match.title,
            address: match.address,
            phone: match.phone || match.phoneUnformatted,
            hours: formatOpeningHours(match.openingHours),
            website: match.website,
            rating: match.totalScore,
            reviewCount: match.reviewsCount,
            categories: match.categories || (match.categoryName ? [match.categoryName] : undefined),
            mapsUrl: match.url,
          };
        }
      }
    } catch {
      // Fall through cleanly to demo fallback or skipped state
    }
  }

  // 3. Preset demo fallback so judges see live NAP diff engine even without APIFY_TOKEN
  if (hasManualData(demoFallback)) {
    return {
      status: "demo-mock",
      provider: "demo-preset",
      query,
      note: token
        ? "Apify Google Maps actor returned no match or timed out — showing preset Maps snapshot for NAP diff demo."
        : "APIFY_TOKEN not configured — showing preset Google Maps snapshot so you can see the live NAP consistency diff engine.",
      name: demoFallback?.name,
      address: demoFallback?.address,
      phone: demoFallback?.phone,
      hours: demoFallback?.hours,
      website: demoFallback?.website,
      rating: demoFallback?.rating,
      reviewCount: demoFallback?.reviewCount,
      categories: demoFallback?.category ? [demoFallback.category] : undefined,
    };
  }

  return {
    status: "skipped",
    provider: "none",
    query,
    note: token
      ? "No matching Google Maps place was returned for this query. You can enter Maps details manually to run the NAP diff."
      : "Set APIFY_TOKEN for live Google Maps lookup, or expand 'Manual Google Maps input' to test the NAP consistency diff.",
  };
}
