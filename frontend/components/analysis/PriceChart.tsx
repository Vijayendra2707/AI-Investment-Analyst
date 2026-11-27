"use client";

import { useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { Panel, Skeleton } from "./primitives";
import { usePriceHistory } from "@/hooks/useMarketData";
import { formatDate, formatNumber, formatPrice, formatSignedPercent, trendClass } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PricePoint, PriceRange } from "@/types/analysis";

const RANGES: PriceRange[] = ["1M", "3M", "6M", "1Y", "5Y"];

interface TooltipPayload {
  payload: PricePoint;
}

function ChartTooltip({
  active,
  payload,
  currency,
}: {
  active?: boolean;
  payload?: TooltipPayload[];
  currency: string | null;
}) {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;
  return (
    <div className="rounded-md border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg">
      <p className="mb-1 font-medium">{formatDate(point.date)}</p>
      <p className="font-mono tabular-nums">Close {formatPrice(point.close, currency)}</p>
      {point.open != null && point.high != null && point.low != null && (
        <p className="font-mono tabular-nums text-muted-foreground">
          O {formatNumber(point.open)} · H {formatNumber(point.high)} · L {formatNumber(point.low)}
        </p>
      )}
    </div>
  );
}

export default function PriceChart({ ticker, currency }: { ticker: string; currency: string | null }) {
  const [range, setRange] = useState<PriceRange>("1Y");
  const { data, loading, error } = usePriceHistory(ticker, range);

  const points = useMemo(() => data?.points ?? [], [data]);
  const change = useMemo(() => {
    if (points.length < 2) return null;
    const first = points[0].close;
    const last = points[points.length - 1].close;
    return first ? ((last - first) / first) * 100 : null;
  }, [points]);

  const up = (change ?? 0) >= 0;
  const color = up ? "var(--positive)" : "var(--negative)";
  const gradientId = `price-fill-${ticker}`;

  return (
    <Panel
      title="Price history"
      description={
        change != null ? (
          <span>
            <span className={cn("font-mono tabular-nums", trendClass(change))}>{formatSignedPercent(change)}</span>{" "}
            over {range} · daily close · {data?.source ?? "market data"}
          </span>
        ) : (
          `Daily close${data?.source ? ` · ${data.source}` : ""}`
        )
      }
      action={
        <div role="group" aria-label="Chart range" className="flex rounded-lg border border-border p-0.5 print:hidden">
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              aria-pressed={range === r}
              className={cn(
                "rounded-md px-2 py-1 text-[11px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                range === r ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {r}
            </button>
          ))}
        </div>
      }
    >
      <div className="h-64 w-full sm:h-72">
        {loading ? (
          <Skeleton className="h-full w-full" />
        ) : error ? (
          <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
            Price history unavailable: {error}
          </div>
        ) : points.length === 0 ? (
          <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
            No price history returned for {ticker}.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={points} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={color} stopOpacity={0.18} />
                  <stop offset="100%" stopColor={color} stopOpacity={0} />
                </linearGradient>
              </defs>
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
                tickFormatter={(v: number) => formatNumber(v, 0)}
                tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                width={48}
                orientation="right"
              />
              <Tooltip
                content={<ChartTooltip currency={currency} />}
                cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
              />
              <Area
                type="monotone"
                dataKey="close"
                stroke={color}
                strokeWidth={1.75}
                fill={`url(#${gradientId})`}
                isAnimationActive={false}
                dot={false}
                activeDot={{ r: 3.5, strokeWidth: 0, fill: color }}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </Panel>
  );
}
