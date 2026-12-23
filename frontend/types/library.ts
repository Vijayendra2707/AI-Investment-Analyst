import { ChatData, MarketSnapshot } from "./analysis";

export interface ReportMeta {
  id: string;
  title: string;
  company_name: string;
  ticker: string | null;
  query: string;
  workflow: string;
  created_at: number;
}

/** What the frontend stores in a saved report (backend keeps it opaque) */
export interface ReportPayload {
  version: 1;
  result: ChatData;
  snapshot: MarketSnapshot | null;
}

export interface SavedReport extends ReportMeta {
  payload: ReportPayload;
}

export type QuoteStatus = "ok" | "not_covered" | "unavailable";

export interface WatchlistItem {
  ticker: string;
  company_name: string | null;
  exchange: string | null;
  added_at: number;
  quote_status?: QuoteStatus;
  name?: string | null;
  price?: number | null;
  change?: number | null;
  change_percentage?: number | null;
  day_low?: number | null;
  day_high?: number | null;
  year_low?: number | null;
  year_high?: number | null;
  market_cap?: number | null;
  volume?: number | null;
  currency?: string | null;
  source?: string;
}
