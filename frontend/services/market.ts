import api from "./api";
import {
  ApiEnvelope,
  MarketSnapshot,
  PriceHistory,
  PriceRange,
  Technicals,
} from "@/types/analysis";

// In-memory caches so re-renders and tab switches don't refetch.
const snapshotCache = new Map<string, Promise<MarketSnapshot>>();
const historyCache = new Map<string, Promise<PriceHistory>>();

export function getSnapshot(ticker: string): Promise<MarketSnapshot> {
  const key = ticker.toUpperCase();
  let request = snapshotCache.get(key);
  if (!request) {
    request = api
      .get<ApiEnvelope<MarketSnapshot>>(`/market/${encodeURIComponent(key)}/snapshot`)
      .then((r) => r.data.data);
    request.catch(() => snapshotCache.delete(key));
    snapshotCache.set(key, request);
  }
  return request;
}

export function getHistory(ticker: string, range: PriceRange): Promise<PriceHistory> {
  const key = `${ticker.toUpperCase()}:${range}`;
  let request = historyCache.get(key);
  if (!request) {
    request = api
      .get<ApiEnvelope<PriceHistory>>(
        `/market/${encodeURIComponent(ticker.toUpperCase())}/history`,
        { params: { range } }
      )
      .then((r) => r.data.data);
    request.catch(() => historyCache.delete(key));
    historyCache.set(key, request);
  }
  return request;
}

export interface CompanyMatch {
  ticker: string;
  company_name: string;
  exchange: string;
  exchange_full_name: string | null;
  currency: string | null;
  listings: number;
}

const searchCache = new Map<string, Promise<CompanyMatch[]>>();

/** Name or ticker lookup via the resolver's FMP search (no LLM). */
export function searchCompanies(query: string): Promise<CompanyMatch[]> {
  const key = query.trim().toLowerCase();
  let request = searchCache.get(key);
  if (!request) {
    request = api
      .get<ApiEnvelope<CompanyMatch[]>>("/market/search", { params: { q: query.trim() } })
      .then((r) => r.data.data);
    request.catch(() => searchCache.delete(key));
    searchCache.set(key, request);
  }
  return request;
}

const technicalsCache = new Map<string, Promise<Technicals>>();

/** Trend, momentum and volatility indicators (computed server-side from daily prices). */
export function getTechnicals(ticker: string): Promise<Technicals> {
  const key = ticker.toUpperCase();
  let request = technicalsCache.get(key);
  if (!request) {
    request = api.get<ApiEnvelope<Technicals>>(`/market/${encodeURIComponent(key)}/technicals`).then((r) => r.data.data);
    request.catch(() => technicalsCache.delete(key));
    technicalsCache.set(key, request);
  }
  return request;
}
