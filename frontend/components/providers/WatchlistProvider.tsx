"use client";

import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { addToWatchlist, listWatchlist, removeFromWatchlist } from "@/services/library";

interface WatchlistContextValue {
  /** Uppercase tickers in the user's watchlist; null until loaded */
  tickers: Set<string> | null;
  has: (ticker: string) => boolean;
  add: (item: { ticker: string; company_name?: string | null; exchange?: string | null }) => Promise<void>;
  remove: (ticker: string) => Promise<void>;
  /** Bumps whenever membership changes, so pages can refetch quotes */
  version: number;
}

const WatchlistContext = createContext<WatchlistContextValue | null>(null);

export function useWatchlist(): WatchlistContextValue {
  const value = useContext(WatchlistContext);
  if (!value) throw new Error("useWatchlist must be used inside <WatchlistProvider>");
  return value;
}

/** Keeps watchlist membership (without quotes) for the header toggle and the Watchlist page. */
export default function WatchlistProvider({ children }: { children: ReactNode }) {
  const [tickers, setTickers] = useState<Set<string> | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    listWatchlist(false)
      .then((items) => setTickers(new Set(items.map((i) => i.ticker.toUpperCase()))))
      .catch(() => setTickers(new Set()));
  }, []);

  const has = useCallback((ticker: string) => tickers?.has(ticker.toUpperCase()) ?? false, [tickers]);

  const add = useCallback(
    async (item: { ticker: string; company_name?: string | null; exchange?: string | null }) => {
      const saved = await addToWatchlist(item);
      setTickers((prev) => new Set(prev ?? []).add(saved.ticker.toUpperCase()));
      setVersion((v) => v + 1);
    },
    []
  );

  const remove = useCallback(async (ticker: string) => {
    await removeFromWatchlist(ticker);
    setTickers((prev) => {
      const next = new Set(prev ?? []);
      next.delete(ticker.toUpperCase());
      return next;
    });
    setVersion((v) => v + 1);
  }, []);

  const value = useMemo(() => ({ tickers, has, add, remove, version }), [tickers, has, add, remove, version]);

  return <WatchlistContext.Provider value={value}>{children}</WatchlistContext.Provider>;
}
