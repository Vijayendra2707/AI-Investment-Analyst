"use client";

import { useMemo, useState } from "react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { Panel, Skeleton } from "@/components/analysis/primitives";
import { usePriceHistories } from "@/hooks/useMarketData";
import { formatDate, formatSignedPercent } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PriceRange } from "@/types/analysis";

const RANGES: PriceRange[] = ["1M", "3M", "6M", "1Y", "5Y"];
const COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)"];

/**
 * Each series is rebased to 100 at its first close in the range, so stocks in
 * different currencies and price levels can be compared on % performance.
 */
export default function RelativePerformanceChart({ tickers }: { tickers: string[] }) {
  const [range, setRange] = useState<PriceRange>("1Y");
  const { data, loading } = usePriceHistories(tickers, range);

  const { rows, failed, changes } = useMemo(() => {
    const byDate = new Map<string, Record<string, number | string>>();
    const failedTickers: string[] = [];
    const change: Record<string, number> = {};

    for (const series of data ?? []) {
      const points = series.data?.points ?? [];
      if (points.length < 2) {
        failedTickers.push(series.ticker);
        continue;
      }
      const base = points[0].close;
      change[series.ticker] = (points[points.length - 1].close / base - 1) * 100;
      for (const p of points) {
        const row = byDate.get(p.date) ?? { date: p.date };
        row[series.ticker] = (p.close / base) * 100;
        byDate.set(p.date, row);
      }
    }
    return {
      rows: [...byDate.values()].sort((a, b) => String(a.date).localeCompare(String(b.date))),
      failed: failedTickers,
      changes: change,
    };
  }, [data]);

  const plotted = tickers.filter((t) => !failed.includes(t));

  return (
    <Panel
      title="Relative performance"
      description="Rebased to 100 at the start of the range · daily close"
      action={
        <div role="group" aria-label="Chart range" className="flex rounded-lg border border-border p-0.5 print:hidden">
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={range === r}
              onClick={() => setRange(r)}
              className={cn(
                "rounded-md px-2 py-1 text-[11px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring",
                range === r ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {r}
            </button>
          ))}
        </div>
      }
    >
      {plotted.length > 0 && !loading && (
        <div className="mb-3 flex flex-wrap gap-3 text-xs">
          {plotted.map((t) => (
            <span key={t} className="font-mono">
              {t}{" "}
              <span className={changes[t] >= 0 ? "text-positive" : "text-negative"}>{formatSignedPercent(changes[t])}</span>
            </span>
          ))}
        </div>
      )}
      <div className="h-64 w-full sm:h-72">
        {loading ? (
          <Skeleton className="h-full w-full" />
        ) : plotted.length === 0 ? (
          <div className="flex h-full items-center justify-center text-sm text-muted-foreground">No price history available.</div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rows} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis
                dataKey="date"
                tickFormatter={(d: string) => formatDate(d, range === "5Y")}
                tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                minTickGap={40}
              />
              <YAxis
                domain={["auto", "auto"]}
                tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                width={40}
                orientation="right"
              />
              <Tooltip
                labelFormatter={(d) => formatDate(String(d))}
                formatter={(v, name) => [`${Number(v).toFixed(1)} (${formatSignedPercent(Number(v) - 100, 1)})`, name]}
                contentStyle={{
                  background: "var(--popover)",
                  border: "1px solid var(--border)",
                  borderRadius: 6,
                  fontSize: 12,
                  color: "var(--popover-foreground)",
                }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              {plotted.map((t, i) => (
                <Line
                  key={t}
                  type="monotone"
                  dataKey={t}
                  stroke={COLORS[i % COLORS.length]}
                  strokeWidth={1.75}
                  dot={false}
                  connectNulls
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
      {failed.length > 0 && !loading && (
        <p className="mt-2 text-xs text-muted-foreground">No price history for {failed.join(", ")}.</p>
      )}
    </Panel>
  );
}
