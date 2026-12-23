import { describe, expect, it } from "vitest";

import { toComparison, toDetailViews, toInvestmentViews } from "./analysis-adapter";
import { buildReportMarkdown } from "./report-markdown";
import { ChatData, Company } from "@/types/analysis";

const NVDA: Company = {
  input_name: "NVIDIA",
  company_name: "NVIDIA Corporation",
  ticker: "NVDA",
  exchange: "NASDAQ",
  is_public: true,
  key: "NVDA",
};

const REPORT = {
  company: "NVIDIA Corporation",
  executive_summary: "Exec summary.",
  news_summary: "N",
  financial_summary: "F",
  risk_summary: "R",
  recommendation_summary: "Rec",
  overall_confidence: "Medium",
  conclusion: "Conclusion.",
};

function investment(overrides: Partial<ChatData> = {}): ChatData {
  return {
    workflow: "investment",
    companies: [NVDA],
    response: { NVDA: REPORT },
    details: {
      NVDA: {
        finance: { company_name: "NVIDIA", summary: "Finance analysis failed: Error code: 429 - rate limit org_123" },
        news: {
          news_summary: "News.",
          key_events: ["Launch", "", 42 as unknown as string],
          opportunities: [],
          risks: ["Export rules"],
          investor_impact: "Positive",
        },
        risks: null,
        recommendation: null,
        sources: [{ title: "Story", url: "https://news.example/a", snippet: "s", published_date: null }],
      },
    },
    ...overrides,
  };
}

describe("toInvestmentViews", () => {
  it("maps report, details and sources per company", () => {
    const [view] = toInvestmentViews(investment());
    expect(view.name).toBe("NVIDIA Corporation");
    expect(view.ticker).toBe("NVDA");
    expect(view.report.data?.executive_summary).toBe("Exec summary.");
    expect(view.sources).toHaveLength(1);
  });

  it("turns agent fallbacks into unavailable sections with a readable reason", () => {
    const [view] = toInvestmentViews(investment());
    expect(view.finance.data).toBeNull();
    expect(view.finance.note).toBe("Finance analysis failed: the LLM provider rate limit was reached. Retry in a minute.");
    expect(view.finance.note).not.toContain("org_123");
    expect(view.risks).toEqual({ data: null, note: null });
  });

  it("drops empty and non-string list items", () => {
    const [view] = toInvestmentViews(investment());
    expect(view.news.data?.key_events).toEqual(["Launch"]);
  });

  it("handles a report fallback and missing details", () => {
    const [view] = toInvestmentViews(
      investment({ response: { NVDA: { company_name: "NVIDIA", summary: "Report unavailable because prerequisite analysis is missing." } }, details: undefined })
    );
    expect(view.report.data).toBeNull();
    expect(view.report.note).toContain("prerequisite");
    expect(view.sources).toEqual([]);
  });
});

describe("toDetailViews / toComparison", () => {
  it("builds views for news/finance workflows from companies and details", () => {
    const views = toDetailViews(investment({ workflow: "news", response: {} }));
    expect(views.map((v) => v.key)).toEqual(["NVDA"]);
    expect(views[0].news.data?.news_summary).toBe("News.");
  });

  it("recognizes comparison payloads only when structured", () => {
    expect(toComparison(investment({ workflow: "comparison", response: { executive_summary: "x" } }))).not.toBeNull();
    expect(toComparison(investment({ workflow: "comparison", response: {} }))).toBeNull();
  });
});

describe("buildReportMarkdown", () => {
  it("includes available sections, unavailable notes, sources and limitations", () => {
    const [view] = toInvestmentViews(investment());
    const md = buildReportMarkdown({ view, snapshot: null, query: "Analyze NVIDIA", generatedAt: Date.UTC(2026, 10, 27) });
    expect(md).toContain("# NVIDIA Corporation investment analysis");
    expect(md).toContain("Exec summary.");
    expect(md).toContain("_Unavailable: Finance analysis failed");
    expect(md).toContain("1. [Story](https://news.example/a)");
    expect(md).toContain("Not investment advice.");
  });

  it("neutralizes HTML from agent text", () => {
    const [view] = toInvestmentViews(
      investment({ response: { NVDA: { ...REPORT, executive_summary: "<script>alert(1)</script>" } } })
    );
    const md = buildReportMarkdown({ view, snapshot: null, query: "q", generatedAt: 0 });
    expect(md).not.toContain("<script>");
    expect(md).toContain("&lt;script&gt;");
  });
});

describe("hybrid recommendation export", () => {
  it("shows the hybrid outlook, used and excluded ML evidence, and no uncalibrated confidence", () => {
    const hybrid = {
      outlook: "HOLD",
      investment_horizon: "Short Term",
      fundamental_outlook: { recommendation: "BUY", summary: "Research.", reasons: [] },
      ml_outlook: { outlook: "unfavorable" as const, summary: "", available: true, as_of: "2026-11-25", stale: false, market: "US" },
      agreement: "Conflicting" as const,
      thesis: "Hybrid thesis.",
      reasoning: "Weighed.",
      disagreement_explanation: "Fundamentals strong but ranked low vs peers.",
      key_risks: [],
      ml_evidence_used: [{ horizon: "3M" as const, percentile: 12, rank: 60, universe_size: 70, status: "validated" as const, status_label: "Validated", emphasis: "primary" as const, selected_model: "xgboost", holdout_ic: 0.05, holdout_ic_95ci: null, walk_forward_ics: [], holdout_independent_periods: 4 }],
      ml_evidence_excluded: [{ horizon: "12M" as const, percentile: 90, rank: 3, universe_size: 70, status: "promising" as const, status_label: "Promising", emphasis: "secondary" as const, selected_model: "xgboost", holdout_ic: 0.08, holdout_ic_95ci: null, walk_forward_ics: [], holdout_independent_periods: 1, reason: "Horizon doesn't match the Short Term recommendation." }],
      model_limitations: [],
      technical_analysis: "Not implemented",
      synthesis: "complete" as const,
    };
    const data = investment();
    data.details!.NVDA.recommendation = {
      company_name: "NVIDIA", recommendation: "BUY", confidence: 85, investment_horizon: "Short Term",
      reasons: [], concerns: [], summary: "Research.", hybrid,
    };
    const [view] = toInvestmentViews(data);
    const md = buildReportMarkdown({ view, snapshot: null, query: "q", generatedAt: 0 });
    expect(md).toContain("## Hybrid investment outlook");
    expect(md).toContain("ML agreement: Conflicting");
    expect(md).toContain("**Why the views differ:**");
    expect(md).toContain("- 3M: rank 60 of 70 (12th percentile), Validated");
    expect(md).toContain("- 12M: Horizon doesn't match");
    expect(md).not.toContain("85/100");
  });
});
