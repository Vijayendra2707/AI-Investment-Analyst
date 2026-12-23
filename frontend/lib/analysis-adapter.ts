// Maps the raw /chat response into typed, UI-friendly view models without
// changing the backend contract. Agent fallbacks ({ summary } only) become
// `null` + a note so components can render an honest unavailable state.

import {
  AgentFallback,
  ChatData,
  Company,
  ComparisonOutput,
  FinanceOutput,
  NewsOutput,
  NewsSource,
  RecommendationOutput,
  ReportOutput,
  RiskOutput,
} from "@/types/analysis";

export interface Section<T> {
  data: T | null;
  /** Reason the section is unavailable, from the backend fallback */
  note: string | null;
}

export interface CompanyAnalysisView {
  key: string;
  company: Company | null;
  name: string;
  ticker: string | null;
  report: Section<ReportOutput>;
  finance: Section<FinanceOutput>;
  news: Section<NewsOutput>;
  risks: Section<RiskOutput>;
  recommendation: Section<RecommendationOutput>;
  sources: NewsSource[];
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Agent fallbacks can embed raw provider errors; show a readable reason instead. */
function cleanNote(summary: string): string {
  const match = summary.match(/^(.*?failed):/i);
  if (!match) return summary;
  if (/\b429\b|rate limit/i.test(summary)) {
    return `${match[1]}: the LLM provider rate limit was reached. Retry in a minute.`;
  }
  return `${match[1]} because of an upstream provider error.`;
}

function section<T>(value: unknown, requiredField: string): Section<T> {
  if (!isObject(value)) return { data: null, note: null };
  if (requiredField in value) return { data: value as T, note: null };
  const fallback = value as Partial<AgentFallback>;
  return { data: null, note: typeof fallback.summary === "string" ? cleanNote(fallback.summary) : null };
}

function asList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string" && v.trim() !== "") : [];
}

function cleanList<T extends object>(data: T | null, fields: (keyof T)[]): T | null {
  if (!data) return null;
  const copy = { ...data };
  for (const field of fields) {
    (copy as Record<keyof T, unknown>)[field] = asList(data[field]);
  }
  return copy;
}

function companyFor(result: ChatData, key: string): Company | null {
  return result.companies.find((c) => c.key === key || c.ticker === key || c.input_name === key) ?? null;
}

function buildCompanyView(result: ChatData, key: string, reportValue: unknown): CompanyAnalysisView {
  const details = result.details?.[key];
  const company = companyFor(result, key);

  const finance = section<FinanceOutput>(details?.finance, "financial_health");
  const news = section<NewsOutput>(details?.news, "news_summary");
  const risks = section<RiskOutput>(details?.risks, "risk_score");
  const recommendation = section<RecommendationOutput>(details?.recommendation, "recommendation");

  return {
    key,
    company,
    name: company?.company_name ?? key,
    ticker: company?.ticker ?? null,
    report: section<ReportOutput>(reportValue, "executive_summary"),
    finance: { ...finance, data: cleanList(finance.data, ["strengths", "weaknesses"]) },
    news: { ...news, data: cleanList(news.data, ["key_events", "opportunities", "risks"]) },
    risks: {
      ...risks,
      data: cleanList(risks.data, ["financial_risks", "market_risks", "operational_risks", "opportunities"]),
    },
    recommendation: {
      ...recommendation,
      data: cleanList(recommendation.data, ["reasons", "concerns"]),
    },
    sources: Array.isArray(details?.sources) ? details!.sources.filter((s) => s && typeof s.url === "string") : [],
  };
}

/** workflow === "investment": response is { [companyKey]: ReportOutput | fallback } */
export function toInvestmentViews(result: ChatData): CompanyAnalysisView[] {
  return Object.entries(result.response ?? {}).map(([key, value]) => buildCompanyView(result, key, value));
}

/** workflow === "news" | "finance" | "news_finance": per-company details, no report */
export function toDetailViews(result: ChatData): CompanyAnalysisView[] {
  const keys = new Set<string>([
    ...result.companies.map((c) => c.key),
    ...Object.keys(result.details ?? {}),
  ]);
  return [...keys].map((key) => buildCompanyView(result, key, null));
}

export function toComparison(result: ChatData): ComparisonOutput | null {
  const response = result.response as Record<string, unknown>;
  return isObject(response) && "executive_summary" in response ? (response as unknown as ComparisonOutput) : null;
}
