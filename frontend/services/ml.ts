import api from "./api";
import { ApiEnvelope } from "@/types/analysis";
import { HorizonKey, MlRankings, MlSignal } from "@/types/ml";

const signalCache = new Map<string, Promise<MlSignal>>();
const rankingsCache = new Map<HorizonKey, Promise<MlRankings>>();

export function getMlSignal(ticker: string): Promise<MlSignal> {
  const key = ticker.toUpperCase();
  let request = signalCache.get(key);
  if (!request) {
    request = api.get<ApiEnvelope<MlSignal>>(`/ml/signal/${encodeURIComponent(key)}`).then((r) => r.data.data);
    request.catch(() => signalCache.delete(key));
    signalCache.set(key, request);
  }
  return request;
}

export function getMlRankings(horizon: HorizonKey): Promise<MlRankings> {
  let request = rankingsCache.get(horizon);
  if (!request) {
    request = api.get<ApiEnvelope<MlRankings>>("/ml/rankings", { params: { horizon } }).then((r) => r.data.data);
    request.catch(() => rankingsCache.delete(horizon));
    rankingsCache.set(horizon, request);
  }
  return request;
}
