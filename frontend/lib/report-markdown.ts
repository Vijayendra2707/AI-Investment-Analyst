// Builds a self-contained Markdown report from the same view model the UI
// renders. Only backend-provided values are included.

import { CompanyAnalysisView } from "./analysis-adapter";
import {
  DASH,
  formatCompact,
  formatDate,
  formatNumber,
  formatPrice,
  formatRatioPercent,
  formatSignedPercent,
  safeUrl,
} from "./format";
import { MarketSnapshot } from "@/types/analysis";

function escape(text: string): string {
  // Keep agent text readable but neutralize Markdown/HTML that could alter structure.
  return text.replace(/[<>]/g, (c) => (c === "<" ? "&lt;" : "&gt;")).trim();
}

function list(items: string[]): string {
  return items.length ? items.map((i) => `- ${escape(i)}`).join("\n") : "_None reported._";
}

function metricRows(s: MarketSnapshot): string {
  const rows: [string, string][] = [
    ["Price", `${formatPrice(s.price, s.currency)} (${formatSignedPercent(s.change_percentage)} on day)`],
    ["Market cap", formatCompact(s.market_cap, s.currency)],
    ["P/E", formatNumber(s.pe_ratio, 1)],
    ["EPS", formatPrice(s.eps, s.currency)],
    ["Revenue", formatCompact(s.revenue, s.currency)],
    ["Net income", formatCompact(s.net_income, s.currency)],
    ["Net margin", formatRatioPercent(s.net_margin)],
    ["52-week range", s.low_52w != null && s.high_52w != null ? `${formatNumber(s.low_52w)} – ${formatNumber(s.high_52w)}` : DASH],
    ["Beta", formatNumber(s.beta, 2)],
  ];
  return ["| Metric | Value |", "| --- | --- |", ...rows.filter(([, v]) => v !== DASH).map(([k, v]) => `| ${k} | ${v} |`)].join("\n");
}

export function buildReportMarkdown({
  view,
  snapshot,
  query,
  generatedAt,
  title,
}: {
  view: CompanyAnalysisView;
  snapshot: MarketSnapshot | null;
  query: string;
  generatedAt: number;
  title?: string;
}): string {
  const out: string[] = [];
  const report = view.report.data;
  const rec = view.recommendation.data;
  const finance = view.finance.data;
  const news = view.news.data;
  const risks = view.risks.data;

  out.push(`# ${escape(title ?? `${view.name} investment analysis`)}`);
  out.push(
    [
      `**Company:** ${escape(view.name)}${view.ticker ? ` (${view.ticker})` : ""}`,
      snapshot?.exchange ? `**Exchange:** ${snapshot.exchange}` : null,
      snapshot?.sector ? `**Sector:** ${snapshot.sector}${snapshot.industry ? ` · ${snapshot.industry}` : ""}` : null,
      `**Query:** ${escape(query)}`,
      `**Generated:** ${formatDate(generatedAt)} by AlphaFlow AI`,
    ]
      .filter(Boolean)
      .join("  \n")
  );

  if (snapshot) {
    out.push(`## Key metrics\n\n_Source: ${snapshot.source}, retrieved ${snapshot.as_of}${snapshot.fiscal_year ? `; fundamentals FY${snapshot.fiscal_year}` : ""}._\n\n${metricRows(snapshot)}`);
  }

  if (report) {
    out.push(`## Executive summary\n\n${escape(report.executive_summary)}\n\n_Report confidence: ${report.overall_confidence}_`);
  } else if (view.report.note) {
    out.push(`## Executive summary\n\n_Unavailable: ${escape(view.report.note)}_`);
  }

  if (rec) {
    out.push(
      `## Agent research view\n\n**${rec.recommendation}** · ${rec.investment_horizon}\n\n${escape(rec.summary)}\n\n### Reasons\n\n${list(rec.reasons)}\n\n### Concerns\n\n${list(rec.concerns)}`
    );
  }

  const hybrid = rec?.hybrid;
  if (hybrid) {
    const used = hybrid.ml_evidence_used.map(
      (e) => `- ${e.horizon}: rank ${e.rank} of ${e.universe_size} (${e.percentile.toFixed(0)}th percentile), ${e.status_label}${e.emphasis === "secondary" ? ", lower weight" : ""}`
    );
    const excluded = hybrid.ml_evidence_excluded.map((e) => `- ${e.horizon}: ${escape(e.reason ?? e.status_label)}`);
    out.push(
      [
        `## Hybrid investment outlook`,
        `**${hybrid.outlook}** · ${hybrid.investment_horizon} · research view ${hybrid.fundamental_outlook.recommendation} · ML agreement: ${hybrid.agreement}`,
        escape(hybrid.thesis ?? ""),
        hybrid.reasoning ? escape(hybrid.reasoning) : null,
        hybrid.disagreement_explanation ? `**Why the views differ:** ${escape(hybrid.disagreement_explanation)}` : null,
        `### ML evidence used\n\n${used.length ? used.join("\n") : "_None eligible for this horizon._"}`,
        `### ML evidence not used\n\n${excluded.length ? excluded.join("\n") : "_None._"}`,
        "ML ranks compare the stock with same-market peers on expected return vs the market benchmark; they are not probabilities or return forecasts.",
      ]
        .filter(Boolean)
        .join("\n\n")
    );
  }

  if (finance) {
    out.push(
      `## Financials\n\n${escape(finance.summary)}\n\n- **Financial health:** ${escape(finance.financial_health)}\n- **Growth potential:** ${escape(finance.growth_potential)}\n- **Profitability:** ${escape(finance.profitability)}\n- **Valuation:** ${escape(finance.valuation)}\n\n### Strengths\n\n${list(finance.strengths)}\n\n### Weaknesses\n\n${list(finance.weaknesses)}`
    );
  } else if (view.finance.note) {
    out.push(`## Financials\n\n_Unavailable: ${escape(view.finance.note)}_`);
  }

  if (news) {
    out.push(
      `## News\n\n${escape(news.news_summary)}\n\n**Investor impact:** ${escape(news.investor_impact)}\n\n### Key events\n\n${list(news.key_events)}\n\n### Opportunities\n\n${list(news.opportunities)}\n\n### Risks\n\n${list(news.risks)}`
    );
  } else if (view.news.note) {
    out.push(`## News\n\n_Unavailable: ${escape(view.news.note)}_`);
  }

  if (risks) {
    out.push(
      `## Risk analysis\n\n**Overall risk:** ${risks.overall_risk} (${risks.risk_score}/100, qualitative agent score)\n\n${escape(risks.summary)}\n\n### Financial risks\n\n${list(risks.financial_risks)}\n\n### Market and macro risks\n\n${list(risks.market_risks)}\n\n### Operational risks\n\n${list(risks.operational_risks)}`
    );
  } else if (view.risks.note) {
    out.push(`## Risk analysis\n\n_Unavailable: ${escape(view.risks.note)}_`);
  }

  if (report?.conclusion) out.push(`## Conclusion\n\n${escape(report.conclusion)}`);

  const sources = view.sources
    .map((s) => ({ ...s, href: safeUrl(s.url) }))
    .filter((s) => s.href)
    .map((s, i) => `${i + 1}. [${escape(s.title || s.href!)}](${s.href})${s.published_date ? ` · ${formatDate(s.published_date)}` : ""}`);
  out.push(
    `## Sources\n\n${sources.length ? sources.join("\n") : "_No news sources returned._"}\n\nData providers: Financial Modeling Prep (company profile, income statement, ratios); Tavily (news search); LLM agents (analysis synthesis).`
  );

  out.push(
    `## Limitations\n\n- AI-generated research from LLM agents; verify figures with primary sources.\n- Technical indicators and the ML ranking signal were not part of this analysis.\n- Not investment advice.`
  );

  return out.join("\n\n") + "\n";
}

export function downloadText(filename: string, content: string, type = "text/markdown") {
  const blob = new Blob([content], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function reportFilename(name: string, ticker: string | null, timestamp: number): string {
  const slug = (ticker || name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const date = new Date(timestamp).toISOString().slice(0, 10);
  return `alphaflow-${slug || "report"}-${date}.md`;
}
