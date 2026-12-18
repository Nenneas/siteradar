export type AppLang = "de" | "en";

export interface ManualMapsInput {
  name?: string;
  address?: string;
  phone?: string;
  hours?: string;
  website?: string;
  rating?: number;
  reviewCount?: number;
  category?: string;
}

export interface PartnerFooter {
  name?: string;
  email?: string;
  phone?: string;
}

export interface AuditRequest {
  url: string;
  businessName?: string;
  city?: string;
  manualMaps?: ManualMapsInput;
  partner?: PartnerFooter;
  lang?: AppLang;
}

export type PageRole = "home" | "impressum" | "datenschutz" | "kontakt" | "about" | "other";
export type CrawlProvider = "olostep" | "apify" | "direct";

export interface CrawledPage {
  url: string;
  role: PageRole;
  statusCode: number;
  fetchTimeMs: number;
  htmlBytes: number;
  provider: CrawlProvider;
  title: string;
  metaDescription: string;
  canonical: string | null;
  viewport: string | null;
  lang: string | null;
  h1s: string[];
  headings: { tag: string; text: string }[];
  ogTags: Record<string, string>;
  jsonLd: unknown[];
  telLinks: string[];
  mailtoLinks: string[];
  phonesFound: string[];
  emailsFound: string[];
  addressesFound: string[];
  hoursFound: string[];
  imagesTotal: number;
  imagesWithAlt: number;
  inputsTotal: number;
  inputsWithLabel: number;
  emptyLinks: number;
  renderBlockingScripts: number;
  externalGoogleFonts: boolean;
  trackersFound: string[];
  responseHeaders?: Record<string, string>;
  generatorMeta?: string | null;
  assetUrls?: string[];
  textSnippet: string;
  fullText: string;
  links: { href: string; text: string }[];
}

export interface CrawlResult {
  rootUrl: string;
  provider: CrawlProvider;
  pages: CrawledPage[];
  discoveredLinks: { role: PageRole; url: string }[];
  durationMs: number;
  warnings: string[];
}

export interface MapsListing {
  status: "live" | "manual" | "demo-mock" | "skipped";
  provider: "apify-google-maps" | "manual-input" | "demo-preset" | "none";
  query: string;
  note?: string;
  name?: string;
  address?: string;
  phone?: string;
  hours?: string;
  website?: string;
  rating?: number;
  reviewCount?: number;
  categories?: string[];
  mapsUrl?: string;
}

export interface NapDiffRow {
  field: "Name" | "Address" | "Phone" | "Opening Hours" | "Website";
  mapsValue: string | null;
  websiteValue: string | null;
  status: "match" | "mismatch" | "missing_on_site" | "missing_on_maps" | "unavailable";
  detail: string;
}

export type IssueCategory = "dach" | "maps" | "seo" | "a11y";
export type IssueSeverity = "critical" | "high" | "medium";

export interface AuditIssue {
  id: string;
  category: IssueCategory;
  severity: IssueSeverity;
  title: string;
  explanation: string;
  impact: string;
  ownerTitle: string;
  ownerExplanation: string;
  evidence?: string;
}

export interface CategoryScore {
  key: IssueCategory;
  label: string;
  technicalLabel: string;
  weight: number;
  score: number;
  summary: string;
  passedChecks: string[];
}

export interface ExtractedNap {
  name: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  hours: string | null;
  uidNumber: string | null;
  firmenbuch: string | null;
}

export interface SecurityAdvisory {
  component: string;
  version: string;
  ecosystem: "npm" | "cms" | "runtime";
  severity: "critical" | "high" | "medium" | "info";
  cveIds: string[];
  fixedVersion?: string;
  advisoryUrl?: string;
  ownerSummary: string;
  techDetail: string;
  recommendation: string;
}

export interface AuditResult {
  overallScore: number;
  grade: "A" | "B" | "C" | "D" | "F";
  categories: CategoryScore[];
  issues: AuditIssue[];
  napDiff: NapDiffRow[];
  securityAdvisories: SecurityAdvisory[];
  dachDisclaimer: string;
  extractedNap: ExtractedNap;
}

export interface FixBundle {
  generator: "grok" | "deterministic";
  model?: string;
  executiveSummary: string;
  prioritizedFixes: {
    rank: number;
    severity: IssueSeverity;
    title: string;
    businessImpact: string;
    action: string;
  }[];
  headSeoSnippet: string;
  localBusinessJsonLd: string;
  contactCtaHtml: string;
  dachChecklist: {
    item: string;
    status: "ok" | "missing" | "warning";
    detail: string;
  }[];
  markdownReport: string;
}

export interface DualReports {
  ownerHtml: string;
  ownerMarkdown: string;
  technicianHtml: string;
  technicianMarkdown: string;
}

export interface AgentStepEvent {
  step: string;
  status: "running" | "done" | "warn";
  message: string;
  timestamp: string;
  durationMs?: number;
}

export interface FullAuditResponse {
  runId: string;
  auditedAt: string;
  lang: AppLang;
  url: string;
  crawl: CrawlResult;
  maps: MapsListing;
  audit: AuditResult;
  fixes: FixBundle;
  reports: DualReports;
  steps: AgentStepEvent[];
}

export interface DemoPreset {
  id: string;
  label: string;
  subtitle: string;
  url: string;
  businessName: string;
  city: string;
  demoMapsFallback?: ManualMapsInput;
}

export type LeadSource = "apify" | "olostep" | "openstreetmap" | "demo-pool" | "none";

export type LeadIssueFilter = "impressum" | "privacy" | "tel" | "mobile" | "maps";

export interface LeadSearchPreferences {
  radiusKm?: number;
  maxScore?: number;
  minRating?: number;
  onlyWithPhone?: boolean;
  onlyWithWebsite?: boolean;
  mustHaveIssues?: LeadIssueFilter[];
  customKeywords?: string;
  presets?: string[];
}

export interface LeadDiscoveryRequest {
  location: string;
  branch: string;
  limit?: number;
  lang?: AppLang;
  preferences?: LeadSearchPreferences;
}

export interface OutreachScript {
  subject: string;
  email: string;
  callScript: string;
}

export interface DiscoveredLead {
  id: string;
  name: string;
  branch: string;
  address: string | null;
  phone: string | null;
  website: string | null;
  rating: number | null;
  reviewCount: number | null;
  discoverySource: LeadSource;
  auditStatus: "audited" | "unreachable";
  auditError?: string;
  overallScore: number;
  grade: "A" | "B" | "C" | "D" | "F";
  topIssues: { severity: IssueSeverity; title: string; explanation: string }[];
  fullAudit?: FullAuditResponse;
  outreach: {
    de: OutreachScript;
    en: OutreachScript;
  };
}

export interface LeadDiscoveryResponse {
  runId: string;
  discoveredAt: string;
  lang: AppLang;
  location: string;
  branch: string;
  source: LeadSource;
  sourceNote: string;
  leads: DiscoveredLead[];
  allLeads: DiscoveredLead[];
  totalAudited: number;
  appliedPreferences?: LeadSearchPreferences;
  durationMs: number;
}
