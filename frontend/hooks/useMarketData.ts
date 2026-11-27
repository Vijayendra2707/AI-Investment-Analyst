"use client";

import { useEffect, useState } from "react";

import { getErrorMessage } from "@/services/auth";
import { getHistory, getSnapshot, getTechnicals } from "@/services/market";
import { getMlSignal } from "@/services/ml";
import { MlSignal } from "@/types/ml";
import { MarketSnapshot, PriceHistory, PriceRange, Technicals } from "@/types/analysis";

interface AsyncState<T> {
  key: string | null;
  data: T | null;
  error: string | null;
}

/**
 * Loading is derived from a key mismatch, so effects only set state
 * from async callbacks.
 */
function useAsyncResource<T>(key: string | null, load: () => Promise<T>) {
  const [state, setState] = useState<AsyncState<T>>({ key: null, data: null, error: null });

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    load()
      .then((data) => !cancelled && setState({ key, data, error: null }))
      .catch((error) => !cancelled && setState({ key, data: null, error: getErrorMessage(error) }));
    return () => {
      cancelled = true;
    };
    // `load` is derived from `key`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const current = state.key === key;
  return {
    data: current ? state.data : null,
    error: current ? state.error : null,
    loading: key !== null && !current,
  };
}

export function useSnapshot(ticker: string | null) {
  return useAsyncResource<MarketSnapshot>(ticker, () => getSnapshot(ticker!));
}

export function usePriceHistory(ticker: string | null, range: PriceRange) {
  const key = ticker ? `${ticker}:${range}` : null;
  return useAsyncResource<PriceHistory>(key, () => getHistory(ticker!, range));
}

type Settled<T> = { ticker: string; data: T | null; error: string | null };

function settleAll<T>(tickers: string[], load: (ticker: string) => Promise<T>): Promise<Settled<T>[]> {
  return Promise.all(
    tickers.map((ticker) =>
      load(ticker)
        .then((data) => ({ ticker, data, error: null }))
        .catch((error) => ({ ticker, data: null, error: getErrorMessage(error) }))
    )
  );
}

/** Snapshots for several tickers; individual failures don't fail the batch. */
export function useSnapshots(tickers: string[]) {
  const key = tickers.length ? tickers.join(",") : null;
  return useAsyncResource<Settled<MarketSnapshot>[]>(key, () => settleAll(tickers, getSnapshot));
}

export function usePriceHistories(tickers: string[], range: PriceRange) {
  const key = tickers.length ? `${tickers.join(",")}:${range}` : null;
  return useAsyncResource<Settled<PriceHistory>[]>(key, () => settleAll(tickers, (t) => getHistory(t, range)));
}

/** Experimental ML ranking signal for one ticker (null while loading or unavailable). */
export function useMlSignal(ticker: string | null) {
  return useAsyncResource<MlSignal>(ticker ? `ml:${ticker}` : null, () => getMlSignal(ticker!));
}

/** Technical indicators for one ticker. */
export function useTechnicals(ticker: string | null) {
  return useAsyncResource<Technicals>(ticker ? `tech:${ticker}` : null, () => getTechnicals(ticker!));
}
