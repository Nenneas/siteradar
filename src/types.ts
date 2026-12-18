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

export type AuditFocus = "impressum" | "privacy" | "mobile" | "maps" | "cve" | "seo";

export interface AuditRequest {
  url: string;
  businessName?: string;
  city?: string;
  manualMaps?: ManualMapsInput;
  partner?: PartnerFooter;
  lang?: AppLang;
  /** Saved Settings focus tags — matching findings are prioritized & highlighted. */
  focus?: AuditFocus[];
  /** Demo mode: fast direct crawl + preset Google Maps snapshot (skips external provider calls). */
  demoMode?: boolean;
  fastBatch?: boolean;
}

export type PageRole = "home" | "impressum" | "datenschutz" | "kontakt" | "about" | "other";
export type CrawlProvider = "olostep" | "apify" | "direct" | "grok-research" | "unreachable-fallback";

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
  /** True when no crawl variant could load the homepage. */
  unreachable?: boolean;
  unreachableReason?: string;
  fetchFailures?: { url: string; reason: string; kind: string }[];
  /** HTTPS failed (TLS/cert) and content came via http/provider fallback. */
  httpsBroken?: boolean;
  /** Research-only audit (business name without website / unreachable site). */
  researchMode?: "no-website" | "unreachable";
  researchSource?: "grok" | "maps" | "osm" | "metadata";
  researchNotes?: string[];
  inputLabel?: string;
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
  /** Estimated overall score points lost due to this issue (e.g. 12 => "-12 Pkt."). */
  pointDeduction?: number;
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

export type SiteType =
  | "local_business"
  | "ecommerce_high_traffic"
  | "corporate_saas"
  | "personal_portfolio";

export interface SiteProfile {
  siteType: SiteType;
  siteTypeLabel: string;
  industryHint: string;
  riskLevel: "low" | "medium" | "high";
  riskReason: string;
  agentDecision: string;
}

export interface ScoreBreakdownItem {
  key: string;
  label: string;
  weightPercent: number;
  rawScore: number;
  weightedContribution: number;
  status: "active" | "dynamic" | "not_applicable";
  reason: string;
}

export interface DynamicCriterion {
  id: string;
  title: string;
  status: "pass" | "warn" | "fail";
  impact: "high" | "medium" | "low";
  pointsDelta: number;
  detail: string;
}

export interface ContactInfo {
  companyOrOwner?: string;
  emails: Array<{ value: string; source: string }>;
  phones: Array<{ value: string; source: string }>;
  address?: string;
  contactPageUrl?: string;
  impressumUrl?: string;
  socials: Array<{ platform: string; url: string }>;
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
  siteProfile?: SiteProfile;
  scoreBreakdown?: ScoreBreakdownItem[];
  dynamicCriteria?: DynamicCriterion[];
  contacts?: ContactInfo;
}

export interface FixBundle {
  generator: "grok" | "deterministic";
  model?: string;
  /** 2-4 sentence description of what the website/business is (Grok or deterministic). */
  websiteSummary?: string;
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
  detail?: string;
}

export type AgentActionId =
  | "legal_fix"
  | "legal_explain"
  | "owner_pdf"
  | "tech_fixes"
  | "explain_cve"
  | "maps_explain"
  | "find_similar"
  | "priority"
  | "owner_email"
  | "simulate_fix";

export interface AgentAction {
  id: AgentActionId;
  label: string;
  /** Chat prompt sent to the agent when the chip represents a question. */
  prompt?: string;
  city?: string;
  branch?: string;
}

export interface AgentNarrationEvent {
  phase: "crawl" | "resolve" | "research" | "maps" | "cve" | "classify" | "score" | "fix" | "done" | "error";
  status: "running" | "done" | "warn";
  message: string;
  timestamp: string;
}

export interface AgentChatRequest {
  message: string;
  lang?: AppLang;
  auditId?: string;
  auditContext?: Partial<FullAuditResponse> & { city?: string; businessName?: string };
  focus?: AuditFocus[];
}

export interface AgentChatResponse {
  reply: string;
  suggestedActions: AgentAction[];
  mode: "grok" | "fallback";
  model?: string;
  auditId?: string;
}

export interface FullAuditResponse {
  runId: string;
  auditId?: string;
  auditedAt: string;
  lang: AppLang;
  url: string;
  crawl: CrawlResult;
  maps: MapsListing;
  audit: AuditResult;
  fixes: FixBundle;
  reports: DualReports;
  steps: AgentStepEvent[];
  agentSummary?: string;
  nextSteps?: AgentAction[];
  focus?: AuditFocus[];
  focusIssueIds?: string[];
  city?: string;
  businessName?: string;
  demoMode?: boolean;
  /** Short agent summary of what the website/business is. */
  websiteSummary?: string;
  /** How the audit input was interpreted. */
  inputResolution?: InputResolution;
}

export interface InputResolution {
  originalInput: string;
  kind: "url" | "business-name";
  resolvedUrl?: string;
  resolvedVia?: "google-maps" | "openstreetmap" | "grok" | "input";
  mode: "crawl" | "research-no-website" | "research-unreachable";
  note?: string;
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

export type LeadSource = "apify" | "olostep" | "openstreetmap" | "demo-pool" | "grok-research" | "none";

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
