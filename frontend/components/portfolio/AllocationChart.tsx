"use client";

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

import { formatCompact } from "@/lib/format";
import { Holding } from "@/types/portfolio";

const COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];

/** Allocation by market value within one currency (currencies aren't mixed). */
export default function AllocationChart({ holdings, currency }: { holdings: Holding[]; currency: string }) {
  const rows = holdings
    .filter((h) => h.quote_status === "ok" && h.currency === currency && (h.market_value ?? 0) > 0)
    .map((h) => ({ name: h.ticker, value: h.market_value as number }))
    .sort((a, b) => b.value - a.value);

  const total = rows.reduce((sum, r) => sum + r.value, 0);

  // Group the tail so the chart stays legible.
  const top = rows.slice(0, 6);
  const rest = rows.slice(6).reduce((sum, r) => sum + r.value, 0);
  const data = rest > 0 ? [...top, { name: "Other", value: rest }] : top;

  if (data.length === 0) {
    return <p className="text-sm text-muted-foreground">No priced holdings in {currency}.</p>;
  }

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row xl:flex-col">
      <div className="h-44 w-44 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="100%" stroke="var(--card)" strokeWidth={2} isAnimationActive={false}>
              {data.map((d, i) => (
                <Cell key={d.name} fill={d.name === "Other" ? "var(--muted-foreground)" : COLORS[i % COLORS.length]} />
              ))}
            </Pie>
            <Tooltip
              formatter={(v) => [formatCompact(Number(v), currency), ""]}
              contentStyle={{
                background: "var(--popover)",
                border: "1px solid var(--border)",
                borderRadius: 6,
                fontSize: 12,
                color: "var(--popover-foreground)",
              }}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="w-full space-y-1.5 text-sm">
        {data.map((d, i) => (
          <li key={d.name} className="flex items-center gap-2">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-sm"
              style={{ background: d.name === "Other" ? "var(--muted-foreground)" : COLORS[i % COLORS.length] }}
              aria-hidden
            />
            <span className="flex-1 truncate font-mono text-xs text-foreground">{d.name}</span>
            <span className="font-mono text-xs tabular-nums text-muted-foreground">
              {((d.value / total) * 100).toFixed(1)}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
