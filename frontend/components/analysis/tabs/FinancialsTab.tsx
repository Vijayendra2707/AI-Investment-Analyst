import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { BulletList, InfoTip, Note, Panel, Prose, Skeleton, Unavailable } from "../primitives";
import { CompanyAnalysisView } from "@/lib/analysis-adapter";
import { DASH, formatCompact, formatNumber, formatPrice, formatRatioPercent } from "@/lib/format";
import { MarketSnapshot } from "@/types/analysis";

const ASSESSMENTS: { key: "financial_health" | "growth_potential" | "profitability" | "valuation"; label: string }[] = [
  { key: "financial_health", label: "Financial health" },
  { key: "growth_potential", label: "Growth potential" },
  { key: "profitability", label: "Profitability" },
  { key: "valuation", label: "Valuation" },
];

function MetricTable({ rows }: { rows: { label: string; value: string; tip?: string }[] }) {
  return (
    <table className="w-full text-sm">
      <tbody>
        {rows.map((row) => (
          <tr key={row.label} className="border-b border-border last:border-0">
            <th scope="row" className="py-2 pr-4 text-left font-normal text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                {row.label}
                {row.tip && <InfoTip label={row.label}>{row.tip}</InfoTip>}
              </span>
            </th>
            <td className="py-2 text-right font-mono tabular-nums text-foreground">{row.value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function IncomeBars({ snapshot }: { snapshot: MarketSnapshot }) {
  const data = [
    { name: "Revenue", value: snapshot.revenue },
    { name: "Gross profit", value: snapshot.gross_profit },
    { name: "Operating income", value: snapshot.operating_income },
    { name: "Net income", value: snapshot.net_income },
  ].filter((d): d is { name: string; value: number } => typeof d.value === "number");

  if (data.length === 0) return <p className="text-sm text-muted-foreground">No income statement data.</p>;

  return (
    <div className="h-52 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ left: 8, right: 16 }}>
          <XAxis type="number" hide />
          <YAxis
            type="category"
            dataKey="name"
            width={110}
            tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: "var(--accent)" }}
            formatter={(v) => [formatCompact(Number(v), snapshot.currency), ""]}
            contentStyle={{
              background: "var(--popover)",
              border: "1px solid var(--border)",
              borderRadius: 6,
              fontSize: 12,
              color: "var(--popover-foreground)",
            }}
          />
          <Bar dataKey="value" radius={[0, 4, 4, 0]} isAnimationActive={false} barSize={18}>
            {data.map((d) => (
              <Cell key={d.name} fill={d.value >= 0 ? "var(--chart-1)" : "var(--negative)"} fillOpacity={d.name === "Revenue" ? 0.55 : 0.9} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export default function FinancialsTab({
  view,
  snapshot,
  snapshotLoading,
}: {
  view: CompanyAnalysisView;
  snapshot: MarketSnapshot | null;
  snapshotLoading: boolean;
}) {
  const finance = view.finance.data;
  const fy =
    snapshot?.fundamentals_period === "TTM"
      ? "Trailing twelve months"
      : snapshot?.fiscal_year
        ? `FY${snapshot.fiscal_year}`
        : "latest fiscal year";

  return (
    <div className="space-y-4">
      {finance ? (
        <>
          <Panel title="Financial assessment" description="FinanceAgent analysis of provider data">
            <Prose>{finance.summary}</Prose>
          </Panel>
          <div className="grid gap-4 md:grid-cols-2">
            {ASSESSMENTS.map((a) => (
              <Panel key={a.key} title={a.label}>
                <Prose>{finance[a.key]}</Prose>
              </Panel>
            ))}
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Panel title="Strengths">
              <BulletList items={finance.strengths} tone="positive" />
            </Panel>
            <Panel title="Weaknesses">
              <BulletList items={finance.weaknesses} tone="negative" />
            </Panel>
          </div>
        </>
      ) : (
        <Unavailable title="Financial analysis unavailable">
          {view.finance.note ?? "The finance agent did not return an analysis."}
        </Unavailable>
      )}

      {snapshotLoading ? (
        <Skeleton className="h-64 w-full rounded-xl" />
      ) : snapshot ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Income statement" description={`${fy}${snapshot.period_end ? ` · period ending ${snapshot.period_end}` : ""}`}>
            <IncomeBars snapshot={snapshot} />
          </Panel>
          <Panel title="Ratios and valuation" description={`${fy} · ${snapshot.source}`}>
            <MetricTable
              rows={[
                { label: "Revenue", value: formatCompact(snapshot.revenue, snapshot.currency) },
                { label: "Net income", value: formatCompact(snapshot.net_income, snapshot.currency) },
                { label: "EPS (diluted)", value: formatPrice(snapshot.eps_diluted ?? snapshot.eps, snapshot.currency) },
                { label: "Gross margin", value: formatRatioPercent(snapshot.gross_margin) },
                { label: "Operating margin", value: formatRatioPercent(snapshot.operating_margin) },
                { label: "Net margin", value: formatRatioPercent(snapshot.net_margin) },
                { label: "P/E", value: formatNumber(snapshot.pe_ratio, 1) },
                { label: "Price / book", value: formatNumber(snapshot.price_to_book, 1) },
                { label: "Price / sales", value: formatNumber(snapshot.price_to_sales, 1) },
                {
                  label: "Debt / equity",
                  value: formatNumber(snapshot.debt_to_equity, 2),
                  tip: "Total debt divided by shareholders' equity. Lower means less leverage.",
                },
                {
                  label: "Current ratio",
                  value: formatNumber(snapshot.current_ratio, 2),
                  tip: "Current assets divided by current liabilities. Above 1 means short-term obligations are covered.",
                },
                {
                  label: "Beta",
                  value: formatNumber(snapshot.beta, 2),
                  tip: "Volatility relative to the overall market. 1 moves with the market; above 1 is more volatile.",
                },
              ].filter((r) => r.value !== DASH)}
            />
          </Panel>
        </div>
      ) : null}

      <Note>
        Multi-year trends and cash flow statements aren&apos;t exposed by the API yet; figures shown are the latest annual
        period only.
      </Note>
    </div>
  );
}
