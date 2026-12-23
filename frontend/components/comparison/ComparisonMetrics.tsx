"use client";

import { InfoTip, Panel, Skeleton } from "@/components/analysis/primitives";
import { useSnapshots } from "@/hooks/useMarketData";
import { DASH, formatCompact, formatNumber, formatPrice, formatRatioPercent, formatSignedPercent, trendClass } from "@/lib/format";
import { cn } from "@/lib/utils";
import { MarketSnapshot } from "@/types/analysis";

interface Row {
  label: string;
  render: (s: MarketSnapshot) => string;
  tone?: (s: MarketSnapshot) => string;
  /** Which value is "better" for highlighting; omitted = no highlight */
  better?: "high" | "low";
  value?: (s: MarketSnapshot) => number | null;
  tip?: string;
}

const ROWS: Row[] = [
  { label: "Price", render: (s) => formatPrice(s.price, s.currency) },
  { label: "Day change", render: (s) => formatSignedPercent(s.change_percentage), tone: (s) => trendClass(s.change_percentage) },
  { label: "Market cap", render: (s) => formatCompact(s.market_cap, s.currency), tip: "In each company's reporting currency; not converted." },
  { label: "P/E", render: (s) => formatNumber(s.pe_ratio, 1), better: "low", value: (s) => (s.pe_ratio && s.pe_ratio > 0 ? s.pe_ratio : null) },
  { label: "Revenue", render: (s) => formatCompact(s.revenue, s.currency) },
  { label: "Net margin", render: (s) => formatRatioPercent(s.net_margin), better: "high", value: (s) => s.net_margin },
  { label: "Gross margin", render: (s) => formatRatioPercent(s.gross_margin), better: "high", value: (s) => s.gross_margin },
  { label: "Debt / equity", render: (s) => formatNumber(s.debt_to_equity, 2), better: "low", value: (s) => s.debt_to_equity },
  { label: "Beta", render: (s) => formatNumber(s.beta, 2), tip: "Volatility relative to the market. Above 1 = more volatile." },
  {
    label: "52-week range",
    render: (s) => (s.low_52w != null && s.high_52w != null ? `${formatNumber(s.low_52w)} – ${formatNumber(s.high_52w)}` : DASH),
  },
  { label: "Data", render: (s) => `${s.source}${s.fundamentals_period ? ` · ${s.fundamentals_period}` : ""}` },
];

function best(row: Row, snapshots: (MarketSnapshot | null)[]): number | null {
  if (!row.better || !row.value) return null;
  let index: number | null = null;
  let bestValue: number | null = null;
  snapshots.forEach((s, i) => {
    const v = s ? row.value!(s) : null;
    if (v == null) return;
    if (bestValue == null || (row.better === "high" ? v > bestValue : v < bestValue)) {
      bestValue = v;
      index = i;
    }
  });
  // Only highlight when at least two companies have the value.
  const count = snapshots.filter((s) => s && row.value!(s) != null).length;
  return count >= 2 ? index : null;
}

export default function ComparisonMetrics({ tickers, names }: { tickers: string[]; names: Record<string, string> }) {
  const { data, loading } = useSnapshots(tickers);
  const snapshots = tickers.map((t) => data?.find((d) => d.ticker === t)?.data ?? null);

  return (
    <Panel title="Key metrics" description="Latest market data; highlighted cell = more favorable value where meaningful">
      {loading ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <div className="-mx-4 overflow-x-auto px-4 sm:-mx-5 sm:px-5">
          <table className="w-full min-w-[420px] text-sm">
            <thead>
              <tr className="border-b border-border">
                <th scope="col" className="py-2 pr-4 text-left text-xs font-medium text-muted-foreground">
                  <span className="sr-only">Metric</span>
                </th>
                {tickers.map((t) => (
                  <th key={t} scope="col" className="px-2 py-2 text-right">
                    <span className="block font-mono text-xs font-semibold text-foreground">{t}</span>
                    <span className="block truncate text-[11px] font-normal text-muted-foreground">{names[t] ?? ""}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROWS.map((row) => {
                const winner = best(row, snapshots);
                return (
                  <tr key={row.label} className="border-b border-border last:border-0">
                    <th scope="row" className="py-2 pr-4 text-left text-xs font-normal text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        {row.label}
                        {row.tip && <InfoTip label={row.label}>{row.tip}</InfoTip>}
                      </span>
                    </th>
                    {snapshots.map((s, i) => (
                      <td
                        key={tickers[i]}
                        className={cn(
                          "px-2 py-2 text-right font-mono text-xs tabular-nums text-foreground",
                          row.label === "Data" && "font-sans text-[11px] text-muted-foreground",
                          s && row.tone?.(s),
                          winner === i && "rounded bg-positive/10 text-positive"
                        )}
                      >
                        {s ? row.render(s) : DASH}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
