import api from "./api";
import { ApiEnvelope } from "@/types/analysis";
import { PortfolioData, Holding } from "@/types/portfolio";

export async function getPortfolio(): Promise<PortfolioData> {
  const response = await api.get<ApiEnvelope<PortfolioData>>("/portfolio");
  return response.data.data;
}

export async function addHolding(input: {
  ticker: string;
  company_name?: string | null;
  exchange?: string | null;
  currency?: string | null;
  quantity: number;
  average_cost: number;
}): Promise<Holding> {
  const response = await api.post<ApiEnvelope<Holding>>("/portfolio", input);
  return response.data.data;
}

export async function updateHolding(id: string, quantity: number, averageCost: number): Promise<void> {
  await api.patch(`/portfolio/${encodeURIComponent(id)}`, { quantity, average_cost: averageCost });
}

export async function deleteHolding(id: string): Promise<void> {
  await api.delete(`/portfolio/${encodeURIComponent(id)}`);
}
