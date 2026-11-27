// Types mirroring the FastAPI / LangGraph response contract.
// Source of truth: models/*.py and api/routers/{chat,market}.py in the backend.

export type Workflow =
  | "investment"
  | "comparison"
  | "news"
  | "finance"
  | "news_finance"
  | "portfolio";

export interface Company {
  input_name: string;
  company_name: string;
  ticker: string | null;
  exchange: string;
  currency?: string | null;
  country?: string | null;
  sector?: string | null;
  industry?: string | null;
  is_public: boolean;
  key: string;
}

// Agents return this shape instead of their model when a step fails or is skipped.
export interface AgentFallback {
  company_name?: string;
  summary: string;
}

export interface ReportOutput {
  company: string;
  executive_summary: string;
  news_summary: string;
  financial_summary: string;
  risk_summary: string;
  recommendation_summary: string;
  overall_confidence: string;
  conclusion: string;
}

export interface FinanceOutput {
  financial_health: string;
  growth_potential: string;
  profitability: string;
  valuation: string;
  strengths: string[];
  weaknesses: string[];
  summary: string;
}

export interface NewsOutput {
  news_summary: string;
  key_events: string[];
  opportunities: string[];
  risks: string[];
  investor_impact: string;
}

export interface RiskOutput {
  company_name: string;
  risk_score: number;
  overall_risk: string;
  financial_risks: string[];
  market_risks: string[];
  operational_risks: string[];
  opportunities: string[];
  summary: string;
}

export interface RecommendationOutput {
  company_name: string;
  recommendation: string;
  /** Uncalibrated LLM self-rating; intentionally not displayed. */
  confidence: number;
  investment_horizon: string;
  reasons: string[];
  concerns: string[];
  summary: string;
  hybrid?: HybridRecommendation;
}

// Mirrors services/hybrid_recommendation.py

export type Agreement = "Aligned" | "Conflicting" | "Mixed" | "Unavailable";
export type MlOutlook = "favorable" | "neutral" | "unfavorable" | "mixed" | "unavailable";

export interface MlEvidence {
  horizon: "1M" | "3M" | "6M" | "12M";
  percentile: number;
  rank: number;
  universe_size: number;
  status: "validated" | "promising" | "weak_evidence" | "no_edge";
  status_label: string;
  emphasis: "primary" | "secondary" | null;
  selected_model: string | null;
  holdout_ic: number | null;
  holdout_ic_95ci: [number, number] | null;
  walk_forward_ics: (number | null)[];
  holdout_independent_periods: number | null;
  signal?: "favorable" | "neutral" | "unfavorable";
  reason?: string;
}

export interface HybridRecommendation {
  outlook: string;
  investment_horizon: string;
  fundamental_outlook: { recommendation: string; summary: string | null; reasons: string[] };
  ml_outlook: { outlook: MlOutlook; summary: string; available: boolean; as_of: string | null; stale: boolean; market: string | null };
  agreement: Agreement;
  thesis: string | null;
  reasoning: string;
  disagreement_explanation: string;
  key_risks: string[];
  ml_evidence_used: MlEvidence[];
  ml_evidence_excluded: MlEvidence[];
  model_limitations: string[];
  technical_analysis: string;
  synthesis: "complete" | "skipped" | "failed" | "pending";
}

export interface ComparisonOutput {
  executive_summary: string;
  financial_comparison: string;
  news_comparison: string;
  strengths: Record<string, string[]>;
  weaknesses: Record<string, string[]>;
  winner: string;
  recommendation: string;
  confidence: string;
  conclusion: string;
}

export interface NewsSource {
  title: string | null;
  url: string;
  snippet: string;
  published_date: string | null;
}

export interface CompanyDetails {
  finance: FinanceOutput | AgentFallback | null;
  news: NewsOutput | AgentFallback | null;
  risks: RiskOutput | AgentFallback | null;
  recommendation: RecommendationOutput | AgentFallback | null;
  sources: NewsSource[];
}

export interface ChatData {
  workflow: Workflow | string;
  companies: Company[];
  // Shape depends on workflow; see api/routers/chat.py
  response: Record<string, unknown>;
  details?: Record<string, CompanyDetails>;
}

export interface ApiEnvelope<T> {
  success: boolean;
  data: T;
}

export interface MarketSnapshot {
  ticker: string;
  company_name: string | null;
  exchange: string | null;
  exchange_full_name: string | null;
  currency: string | null;
  sector: string | null;
  industry: string | null;
  website: string | null;
  image: string | null;
  description: string | null;
  price: number | null;
  change: number | null;
  change_percentage: number | null;
  volume: number | null;
  average_volume: number | null;
  market_cap: number | null;
  beta: number | null;
  low_52w: number | null;
  high_52w: number | null;
  last_dividend: number | null;
  fiscal_year: string | null;
  period_end: string | null;
  revenue: number | null;
  gross_profit: number | null;
  operating_income: number | null;
  net_income: number | null;
  eps: number | null;
  eps_diluted: number | null;
  pe_ratio: number | null;
  price_to_book: number | null;
  price_to_sales: number | null;
  gross_margin: number | null;
  operating_margin: number | null;
  net_margin: number | null;
  debt_to_equity: number | null;
  current_ratio: number | null;
  roe: number | null;
  source: string;
  as_of: string;
  /** "FY" = latest fiscal year (FMP), "TTM" = trailing twelve months (Yahoo) */
  fundamentals_period?: "FY" | "TTM";
}

export type PriceRange = "1M" | "3M" | "6M" | "1Y" | "5Y";

export interface PricePoint {
  date: string;
  open: number | null;
  high: number | null;
  low: number | null;
  close: number;
  volume: number | null;
}

export interface PriceHistory {
  ticker: string;
  range: PriceRange;
  points: PricePoint[];
  source: string;
}

// Mirrors tools/technical_analysis.py

export interface TechnicalIndicators {
  price: number | null;
  sma_20: number | null;
  sma_50: number | null;
  sma_200: number | null;
  price_vs_sma_50: number | null;
  price_vs_sma_200: number | null;
  sma_50_vs_200: number | null;
  rsi_14: number | null;
  macd: number | null;
  macd_signal: number | null;
  macd_histogram: number | null;
  macd_recent_crossover: "bullish" | "bearish" | null;
  bollinger_upper: number | null;
  bollinger_lower: number | null;
  bollinger_percent_b: number | null;
  atr_14: number | null;
  atr_percent: number | null;
  volatility_20d: number | null;
  volatility_typical_1y: number | null;
  return_1m: number | null;
  return_3m: number | null;
  return_6m: number | null;
  high_52w: number | null;
  low_52w: number | null;
  from_52w_high: number | null;
  from_52w_low: number | null;
  support_20d: number | null;
  resistance_20d: number | null;
  support_60d: number | null;
  resistance_60d: number | null;
  volume_ratio_20_50: number | null;
}

export interface TechnicalSignal {
  indicator: string;
  observation: string;
  tone: "positive" | "negative" | "warning" | "neutral";
}

export interface TechnicalPoint {
  date: string;
  close: number | null;
  sma_50: number | null;
  sma_200: number | null;
  rsi_14: number | null;
  macd: number | null;
  macd_signal: number | null;
  macd_histogram: number | null;
  bollinger_upper: number | null;
  bollinger_lower: number | null;
}

export interface Technicals {
  ticker: string;
  source: string;
  as_of: string;
  sessions: number;
  trend: "Uptrend" | "Downtrend" | "Sideways / mixed" | "Insufficient history";
  momentum: "Overbought" | "Oversold" | "Neutral" | "Unknown";
  volatility: "Elevated" | "Low" | "Normal" | "Unknown";
  indicators: TechnicalIndicators;
  signals: TechnicalSignal[];
  summary: string;
  series: TechnicalPoint[];
}
