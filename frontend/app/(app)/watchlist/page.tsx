"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Loader2, RefreshCw, Sparkles, Trash2 } from "lucide-react";

import { Skeleton } from "@/components/analysis/primitives";
import CompanySearch from "@/components/common/CompanySearch";
import { PageContainer, PageHeader } from "@/components/common/Page";
import { useConversations } from "@/components/providers/ConversationProvider";
import { useWatchlist } from "@/components/providers/WatchlistProvider";
import { formatCompact, formatNumber, formatPrice, formatSignedPercent, trendClass } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getErrorMessage } from "@/services/auth";
import { listWatchlist } from "@/services/library";
import { CompanyMatch } from "@/services/market";
import { WatchlistItem } from "@/types/library";

function QuoteCells({ item }: { item: WatchlistItem }) {
  if (item.quote_status !== "ok") {
    return (
      <td colSpan={3} className="px-3 py-3 text-xs text-muted-foreground">
        {item.quote_status === "not_covered" ? "No market data provider covers this ticker" : "Quote unavailable"}
      </td>
    );
  }
  return (
    <>
      <td className="px-3 py-3 text-right font-mono tabular-nums text-foreground">{formatPrice(item.price, item.currency)}</td>
      <td className={cn("px-3 py-3 text-right font-mono tabular-nums", trendClass(item.change_percentage))}>
        {formatSignedPercent(item.change_percentage)}
      </td>
      <td className="hidden px-3 py-3 text-right font-mono text-xs tabular-nums text-muted-foreground md:table-cell">
        {item.day_low != null && item.day_high != null ? `${formatNumber(item.day_low)} – ${formatNumber(item.day_high)}` : "—"}
      </td>
    </>
  );
}

export default function WatchlistPage() {
  const router = useRouter();
  const { startConversation } = useConversations();
  const { add, remove, has, version } = useWatchlist();

  const [items, setItems] = useState<WatchlistItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [adding, setAdding] = useState<string | null>(null);
  const [addError, setAddError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listWatchlist(true)
      .then((data) => {
        if (cancelled) return;
        setItems(data);
        setError(null);
      })
      .catch((err) => !cancelled && setError(getErrorMessage(err)));
    return () => {
      cancelled = true;
    };
  }, [version, refreshKey]);

  async function onSelect(company: CompanyMatch) {
    if (has(company.ticker)) return;
    setAdding(company.ticker);
    setAddError(null);
    try {
      await add({ ticker: company.ticker, company_name: company.company_name, exchange: company.exchange });
    } catch (err) {
      setAddError(getErrorMessage(err));
    } finally {
      setAdding(null);
    }
  }

  async function onRemove(symbol: string) {
    setRemoving(symbol);
    try {
      await remove(symbol);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setRemoving(null);
    }
  }

  function analyze(item: WatchlistItem) {
    const id = startConversation(`Analyze ${item.company_name || item.name || item.ticker} (${item.ticker})`);
    router.push(`/chat/${id}`);
  }

  return (
    <PageContainer>
      <PageHeader
        title="Watchlist"
        description="Latest quotes from Financial Modeling Prep, with Yahoo Finance for listings FMP doesn't cover. Prices may be delayed."
        action={
          <button
            type="button"
            onClick={() => setRefreshKey((k) => k + 1)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-sm text-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        }
      />

      <div className="mb-4">
        <CompanySearch onSelect={onSelect} isAdded={has} placeholder="Add a company, e.g. Reliance Industries or AAPL" />
        <p className="mt-1.5 px-1 text-[11px] text-muted-foreground">
          {adding ? (
            <span className="inline-flex items-center gap-1.5">
              <Loader2 className="h-3 w-3 animate-spin" /> Adding {adding}…
            </span>
          ) : (
            "Type a company name or ticker and pick the listing."
          )}
        </p>
      </div>
      {addError && <p role="alert" className="-mt-2 mb-4 text-xs text-negative">{addError}</p>}

      {error ? (
        <p role="alert" className="rounded-xl border border-negative/30 bg-negative/5 px-4 py-3 text-sm text-negative">
          Couldn&apos;t load watchlist: {error}
        </p>
      ) : items === null ? (
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full rounded-lg" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border px-6 py-10 text-center text-sm text-muted-foreground">
          Your watchlist is empty. Search for a company above, or use the Watchlist button on any analysis.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                <th scope="col" className="px-3 py-2.5 text-left font-medium">Company</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Price</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Day</th>
                <th scope="col" className="hidden px-3 py-2.5 text-right font-medium md:table-cell">Day range</th>
                <th scope="col" className="hidden px-3 py-2.5 text-right font-medium lg:table-cell">Market cap</th>
                <th scope="col" className="px-3 py-2.5"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.map((item) => (
                <tr key={item.ticker}>
                  <td className="px-3 py-3">
                    <p className="font-mono text-sm font-semibold text-foreground">{item.ticker}</p>
                    <p className="max-w-[220px] truncate text-xs text-muted-foreground">
                      {item.company_name || item.name || "—"}
                      {item.exchange ? ` · ${item.exchange}` : ""}
                    </p>
                  </td>
                  <QuoteCells item={item} />
                  <td className="hidden px-3 py-3 text-right font-mono text-xs tabular-nums text-muted-foreground lg:table-cell">
                    {item.quote_status === "ok" ? formatCompact(item.market_cap, item.currency) : ""}
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => analyze(item)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-2.5 text-xs font-medium text-foreground outline-none hover:border-primary/40 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-primary" />
                        Analyze
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemove(item.ticker)}
                        disabled={removing === item.ticker}
                        aria-label={`Remove ${item.ticker} from watchlist`}
                        className="rounded-md p-2 text-muted-foreground outline-none hover:bg-negative/10 hover:text-negative focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                      >
                        {removing === item.ticker ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PageContainer>
  );
}
