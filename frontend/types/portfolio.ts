import { QuoteStatus } from "./library";

export interface Holding {
  id: string;
  ticker: string;
  company_name: string | null;
  exchange: string | null;
  currency: string | null;
  quantity: number;
  average_cost: number;
  created_at: number;
  updated_at: number;
  quote_status?: QuoteStatus;
  price?: number;
  change?: number | null;
  change_percentage?: number | null;
  quote_source?: string;
  market_value?: number;
  cost_basis?: number;
  unrealized_pnl?: number;
  unrealized_pnl_percentage?: number | null;
  day_change_value?: number | null;
}

export interface CurrencyTotal {
  currency: string;
  market_value: number;
  cost_basis: number;
  day_change_value: number;
  holdings: number;
  unrealized_pnl: number;
  unrealized_pnl_percentage: number | null;
}

export interface PortfolioData {
  holdings: Holding[];
  totals: CurrencyTotal[];
}
