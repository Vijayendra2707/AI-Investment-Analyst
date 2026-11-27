import api from "./api";
import { ApiEnvelope } from "@/types/analysis";

export interface ScreenerRow {
  ticker: string;
  market: string;
  sector: string | null;
  industry?: string | null;
  name?: string | null;
  currency: string | null;
  market_cap?: number | null;
  pe_ratio?: number | null;
  price?: number | null;
  price_date?: string;
  return_1m?: number | null;
  return_3m?: number | null;
  return_1y?: number | null;
  volatility_3m?: number | null;
  from_52w_high?: number | null;
}

export interface ScreenerData {
  rows: ScreenerRow[];
  generated_at: string;
  source: string;
  universe: {
    version: string | null;
    description: string | null;
    markets: string[];
    survivorship_bias_warning: string | null;
  };
}

export async function getScreener(): Promise<ScreenerData> {
  // The first build on the server can take ~20 seconds.
  const response = await api.get<ApiEnvelope<ScreenerData>>("/screener", { timeout: 120_000 });
  return response.data.data;
}
