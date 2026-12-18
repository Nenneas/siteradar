import { AppLang } from "./types";
import { looksLikeWebsite, normalizeUrl } from "./inputResolver";

/**
 * Grok research fallback: used when the input is a business name without a known website,
 * when a website cannot be crawled, or when lead discovery finds nothing.
 * Uses xAI chat/completions when XAI_API_KEY is set; callers build structured fallbacks otherwise.
 * Note: without live web search Grok answers from model knowledge — results are labeled as research.
 */

export interface GrokBusinessResearch {
  website?: string;
  name?: string;
  summary: string;
  location?: string;
  services?: string;
  recommendations: string[];
  model: string;
}

export interface GrokLeadSuggestion {
  name: string;
  website?: string;
  address?: string;
  phone?: string;
  branch?: string;
}

export function grokModel(): string {
  return process.env.GROK_MODEL?.trim() || "grok-4.3";
}

export function hasGrok(): boolean {
  return Boolean(process.env.XAI_API_KEY?.trim());
}

async function callGrokJson(system: string, user: unknown, timeoutMs = 18000): Promise<Record<string, unknown> | null> {
  const apiKey = process.env.XAI_API_KEY?.trim();
  if (!apiKey) return null;
  try {
    const res = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: grokModel(),
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: system },
          { role: "user", content: JSON.stringify(user) },
        ],
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    let content = data.choices?.[0]?.message?.content?.trim();
    if (!content) return null;
    content = content.replace(/^\`\`\`(?:json)?/i, "").replace(/\`\`\`$/, "").trim();
    const parsed = JSON.parse(content) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function str(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

function strList(v: unknown, max = 5): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && Boolean(x.trim())).map((x) => x.trim()).slice(0, max) : [];
}

function safeWebsite(v: unknown): string | undefined {
  const s = str(v);
  if (!s || /^(unknown|none|null|n\/a|keine|-)$/i.test(s)) return undefined;
  if (!looksLikeWebsite(s)) return undefined;
  try {
    return normalizeUrl(s);
  } catch {
    return undefined;
  }
}

/** Research a business / domain with Grok. Returns null if Grok is unavailable or fails. */
export async function researchBusinessWithGrok(params: {
  query: string;
  businessName?: string;
  city?: string;
  url?: string;
  unreachableReason?: string;
  knownInfo?: Record<string, unknown>;
  lang: AppLang;
}): Promise<GrokBusinessResearch | null> {
  const isDe = params.lang !== "en";
  const system = isDe
    ? "Du bist ein Recherche-Assistent für lokale Betriebe. Nutze dein Wissen über den genannten Betrieb bzw. die Domain. Erfinde keine konkreten Fakten (Adresse, Telefon), wenn du unsicher bist — schreibe dann 'unbekannt'. Antworte als striktes JSON: { website (offizielle Website-URL oder null), name, summary (2–4 klare Sätze: was ist der Betrieb, Angebot, Ort/Zielgruppe, öffentlicher Auftritt), location, services, recommendations (2–4 konkrete Empfehlungen für den Inhaber) }."
    : "You are a research assistant for local businesses. Use your knowledge about the named business or domain. Do not invent concrete facts (address, phone) when unsure — write 'unknown'. Return strict JSON: { website (official website URL or null), name, summary (2-4 clear sentences: what the business is, offering, location/audience, public presence), location, services, recommendations (2-4 concrete owner recommendations) }.";
  const parsed = await callGrokJson(system, {
    input: params.query,
    businessName: params.businessName || undefined,
    city: params.city || undefined,
    url: params.url || undefined,
    unreachableReason: params.unreachableReason || undefined,
    knownPublicInfo: params.knownInfo || undefined,
    task: params.unreachableReason
      ? "The website could not be reached reliably. Explain what the business is, why the site might be unreachable, and what the owner should fix."
      : "Find the likely official website and describe the business.",
  });
  if (!parsed) return null;
  const summary = str(parsed.summary);
  if (!summary) return null;
  return {
    website: safeWebsite(parsed.website),
    name: str(parsed.name),
    summary,
    location: str(parsed.location),
    services: str(parsed.services),
    recommendations: strList(parsed.recommendations, 4),
    model: grokModel(),
  };
}

/** Ask Grok for local businesses when all lead providers found nothing (e.g. unusual location spelling). */
export async function researchLeadsWithGrok(branch: string, location: string, limit: number): Promise<GrokLeadSuggestion[]> {
  const parsed = await callGrokJson(
    "You research local businesses. Given a branch and a location (possibly misspelled, e.g. 'Teschechien/ Vissibrod' = Vyšší Brod, Czechia), list real local businesses you know. Do not invent websites or phone numbers; use null if unsure. Return strict JSON: { normalizedLocation, businesses: [ { name, website, address, phone, branch } ] }.",
    { branch, location, limit },
    18000
  );
  const list = parsed && Array.isArray(parsed.businesses) ? (parsed.businesses as unknown[]) : [];
  const out: GrokLeadSuggestion[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const name = str(rec.name);
    if (!name) continue;
    out.push({
      name,
      website: safeWebsite(rec.website),
      address: str(rec.address),
      phone: str(rec.phone),
      branch: str(rec.branch) || branch,
    });
    if (out.length >= limit) break;
  }
  return out;
}
