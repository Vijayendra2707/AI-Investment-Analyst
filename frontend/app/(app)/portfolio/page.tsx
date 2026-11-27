"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Check, Loader2, Pencil, RefreshCw, Sparkles, Trash2, X } from "lucide-react";

import { Note, Panel, Skeleton } from "@/components/analysis/primitives";
import { PageContainer, PageHeader } from "@/components/common/Page";
import AddHoldingForm from "@/components/portfolio/AddHoldingForm";
import AllocationChart from "@/components/portfolio/AllocationChart";
import { useConversations } from "@/components/providers/ConversationProvider";
import { formatCompact, formatNumber, formatPrice, formatSigned, formatSignedPercent, trendClass } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getErrorMessage } from "@/services/auth";
import { deleteHolding, getPortfolio, updateHolding } from "@/services/portfolio";
import { CurrencyTotal, Holding, PortfolioData } from "@/types/portfolio";

function SummaryCards({ total }: { total: CurrencyTotal }) {
  const items = [
    { label: "Market value", value: formatPrice(total.market_value, total.currency) },
    { label: "Cost basis", value: formatPrice(total.cost_basis, total.currency) },
    {
      label: "Unrealized P&L",
      value: `${formatSigned(total.unrealized_pnl)} (${formatSignedPercent(total.unrealized_pnl_percentage)})`,
      tone: trendClass(total.unrealized_pnl),
    },
    { label: "Today", value: formatSigned(total.day_change_value), tone: trendClass(total.day_change_value) },
  ];
  return (
    <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      {items.map((item) => (
        <div key={item.label} className="rounded-lg border border-border bg-card px-3 py-2.5">
          <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            {item.label} · {total.currency}
          </dt>
          <dd className={cn("mt-1 font-mono text-[15px] font-semibold tabular-nums text-foreground", item.tone)}>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function HoldingRow({ holding, onChanged }: { holding: Holding; onChanged: () => void }) {
  const router = useRouter();
  const { startConversation } = useConversations();
  const [editing, setEditing] = useState(false);
  const [quantity, setQuantity] = useState(String(holding.quantity));
  const [cost, setCost] = useState(String(holding.average_cost));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onChanged();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const priced = holding.quote_status === "ok";
  const smallInput = "h-8 w-24 rounded-md border border-input bg-transparent px-2 text-right font-mono text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <tr className="align-top">
      <td className="px-3 py-3">
        <p className="font-mono text-sm font-semibold text-foreground">{holding.ticker}</p>
        <p className="max-w-[200px] truncate text-xs text-muted-foreground">
          {holding.company_name || "—"}
          {holding.exchange ? ` · ${holding.exchange}` : ""}
        </p>
        {error && <p role="alert" className="mt-1 text-xs text-negative">{error}</p>}
      </td>
      <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">
        {editing ? (
          <input aria-label="Quantity" type="number" min="0" step="any" value={quantity} onChange={(e) => setQuantity(e.target.value)} className={smallInput} />
        ) : (
          formatNumber(holding.quantity, 4)
        )}
      </td>
      <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">
        {editing ? (
          <input aria-label="Average cost" type="number" min="0" step="any" value={cost} onChange={(e) => setCost(e.target.value)} className={smallInput} />
        ) : (
          formatPrice(holding.average_cost, holding.currency)
        )}
      </td>
      {priced ? (
        <>
          <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">
            <span className="text-foreground">{formatPrice(holding.price, holding.currency)}</span>
            <span className={cn("block", trendClass(holding.change_percentage))}>{formatSignedPercent(holding.change_percentage)}</span>
          </td>
          <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-foreground">
            {formatCompact(holding.market_value, holding.currency)}
          </td>
          <td className={cn("px-3 py-3 text-right font-mono text-xs tabular-nums", trendClass(holding.unrealized_pnl))}>
            {formatSigned(holding.unrealized_pnl)}
            <span className="block">{formatSignedPercent(holding.unrealized_pnl_percentage)}</span>
          </td>
        </>
      ) : (
        <td colSpan={3} className="px-3 py-3 text-right text-xs text-muted-foreground">
          {holding.quote_status === "not_covered" ? "No price data for this ticker" : "Price unavailable"}
        </td>
      )}
      <td className="px-3 py-3">
        <div className="flex justify-end gap-1">
          {editing ? (
            <>
              <button
                type="button"
                aria-label="Save position"
                disabled={busy || !(Number(quantity) > 0) || cost === "" || Number(cost) < 0}
                onClick={() =>
                  run(async () => {
                    await updateHolding(holding.id, Number(quantity), Number(cost));
                    setEditing(false);
                  })
                }
                className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              </button>
              <button
                type="button"
                aria-label="Cancel edit"
                onClick={() => {
                  setQuantity(String(holding.quantity));
                  setCost(String(holding.average_cost));
                  setEditing(false);
                }}
                className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                aria-label={`Analyze ${holding.ticker}`}
                title="Run analysis"
                onClick={() => {
                  const id = startConversation(`Analyze ${holding.company_name || holding.ticker} (${holding.ticker})`);
                  router.push(`/chat/${id}`);
                }}
                className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-primary"
              >
                <Sparkles className="h-4 w-4" />
              </button>
              <button type="button" aria-label={`Edit ${holding.ticker}`} onClick={() => setEditing(true)} className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-foreground">
                <Pencil className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label={`Delete ${holding.ticker}`}
                disabled={busy}
                onClick={() => {
                  if (window.confirm(`Remove ${holding.ticker} from your portfolio?`)) void run(() => deleteHolding(holding.id));
                }}
                className="rounded-md p-2 text-muted-foreground hover:bg-negative/10 hover:text-negative disabled:opacity-40"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </>
          )}
        </div>
      </td>
    </tr>
  );
}

export default function PortfolioPage() {
  const router = useRouter();
  const { startConversation } = useConversations();
  const [data, setData] = useState<PortfolioData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [currency, setCurrency] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getPortfolio()
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setError(null);
      })
      .catch((err) => !cancelled && setError(getErrorMessage(err)));
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const refresh = () => setRefreshKey((k) => k + 1);
  const tickers = useMemo(() => new Set(data?.holdings.map((h) => h.ticker.toUpperCase()) ?? []), [data]);
  const activeCurrency = currency && data?.totals.some((t) => t.currency === currency) ? currency : data?.totals[0]?.currency ?? null;
  const activeTotal = data?.totals.find((t) => t.currency === activeCurrency) ?? null;
  const unpriced = data?.holdings.filter((h) => h.quote_status !== "ok").length ?? 0;

  return (
    <PageContainer>
      <PageHeader
        title="My Portfolio"
        description="Positions you enter, valued at the latest available price. Values stay in each listing's currency."
        action={
          <div className="flex gap-2">
          <button
            type="button"
            disabled={!data || data.holdings.length === 0}
            onClick={() => router.push(`/chat/${startConversation("Analyze my portfolio")}`)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground outline-none hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Analyze with AI
          </button>
          <button
            type="button"
            onClick={refresh}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-sm text-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh prices
          </button>
          </div>
        }
      />

      <div className="space-y-5">
        <AddHoldingForm onAdded={refresh} existing={(t) => tickers.has(t.toUpperCase())} />

        {error ? (
          <p role="alert" className="rounded-xl border border-negative/30 bg-negative/5 px-4 py-3 text-sm text-negative">
            Couldn&apos;t load portfolio: {error}
          </p>
        ) : data === null ? (
          <div className="space-y-2">
            <Skeleton className="h-20 w-full rounded-xl" />
            <Skeleton className="h-48 w-full rounded-xl" />
          </div>
        ) : data.holdings.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border px-6 py-10 text-center text-sm text-muted-foreground">
            No holdings yet. Add your first position above.
          </div>
        ) : (
          <>
            {data.totals.length > 1 && (
              <div role="tablist" aria-label="Currency" className="inline-flex rounded-lg border border-border p-0.5">
                {data.totals.map((t) => (
                  <button
                    key={t.currency}
                    role="tab"
                    aria-selected={t.currency === activeCurrency}
                    onClick={() => setCurrency(t.currency)}
                    className={cn(
                      "rounded-md px-3 py-1 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      t.currency === activeCurrency ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {t.currency} · {t.holdings}
                  </button>
                ))}
              </div>
            )}

            {activeTotal && <SummaryCards total={activeTotal} />}

            <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_280px]">
              <div className="min-w-0 overflow-x-auto rounded-xl border border-border bg-card">
                <table className="w-full min-w-[640px] text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs text-muted-foreground">
                      <th scope="col" className="px-3 py-2.5 text-left font-medium">Holding</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-medium">Qty</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-medium">Avg cost</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-medium">Price</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-medium">Value</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-medium">Unrealized</th>
                      <th scope="col" className="px-3 py-2.5"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {data.holdings.map((h) => (
                      <HoldingRow key={`${h.id}:${h.updated_at}`} holding={h} onChanged={refresh} />
                    ))}
                  </tbody>
                </table>
              </div>
              {activeCurrency && (
                <Panel title="Allocation" description={`By market value, ${activeCurrency} holdings`}>
                  <AllocationChart holdings={data.holdings} currency={activeCurrency} />
                </Panel>
              )}
            </div>

            <Note>
              Unrealized P&amp;L = (price − average cost) × quantity. Totals are per currency and exclude {unpriced} holding
              {unpriced === 1 ? "" : "s"}{" "}
              without a price. Historical portfolio performance isn&apos;t tracked yet because
              transactions aren&apos;t recorded, only current positions.
            </Note>
          </>
        )}
      </div>
    </PageContainer>
  );
}
