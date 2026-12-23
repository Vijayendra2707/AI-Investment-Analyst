import api from "./api";
import { ApiEnvelope } from "@/types/analysis";
import { ReportMeta, ReportPayload, SavedReport, WatchlistItem } from "@/types/library";

// ----- Saved reports -----

export async function listReports(): Promise<ReportMeta[]> {
  const response = await api.get<ApiEnvelope<ReportMeta[]>>("/reports");
  return response.data.data;
}

export async function getReport(id: string): Promise<SavedReport> {
  const response = await api.get<ApiEnvelope<SavedReport>>(`/reports/${encodeURIComponent(id)}`);
  return response.data.data;
}

export async function saveReport(input: {
  title: string;
  company_name: string;
  ticker: string | null;
  query: string;
  workflow: string;
  payload: ReportPayload;
}): Promise<ReportMeta> {
  const response = await api.post<ApiEnvelope<ReportMeta>>("/reports", input);
  return response.data.data;
}

export async function renameReport(id: string, title: string): Promise<void> {
  await api.patch(`/reports/${encodeURIComponent(id)}`, { title });
}

export async function deleteReport(id: string): Promise<void> {
  await api.delete(`/reports/${encodeURIComponent(id)}`);
}

// ----- Watchlist -----

export async function listWatchlist(withQuotes = true): Promise<WatchlistItem[]> {
  const response = await api.get<ApiEnvelope<WatchlistItem[]>>("/watchlist", {
    params: { quotes: withQuotes },
  });
  return response.data.data;
}

export async function addToWatchlist(item: {
  ticker: string;
  company_name?: string | null;
  exchange?: string | null;
}): Promise<WatchlistItem> {
  const response = await api.post<ApiEnvelope<WatchlistItem>>("/watchlist", item);
  return response.data.data;
}

export async function removeFromWatchlist(ticker: string): Promise<void> {
  await api.delete(`/watchlist/${encodeURIComponent(ticker)}`);
}
