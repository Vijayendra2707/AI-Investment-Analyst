import { InfoTip, Skeleton } from "./primitives";
import { DASH, formatCompact, formatNumber, formatPrice } from "@/lib/format";
import { MarketSnapshot } from "@/types/analysis";

interface Metric {
  label: string;
  value: string;
  sub?: string;
  tip?: string;
}

function buildMetrics(s: MarketSnapshot): Metric[] {
  const fy = s.fundamentals_period === "TTM" ? "TTM" : s.fiscal_year ? `FY${s.fiscal_year}` : undefined;
  return [
    { label: "Market cap", value: formatCompact(s.market_cap, s.currency) },
    {
      label: "P/E ratio",
      value: formatNumber(s.pe_ratio, 1),
      sub: fy,
      tip: `Price-to-earnings from ${s.source} (${s.fundamentals_period === "TTM" ? "trailing twelve months" : "latest annual ratios"}).`,
    },
    { label: "EPS", value: formatPrice(s.eps, s.currency), sub: fy, tip: s.fundamentals_period === "TTM" ? "Earnings per share, trailing twelve months." : "Earnings per share, latest fiscal year." },
    { label: "Revenue", value: formatCompact(s.revenue, s.currency), sub: fy },
    {
      label: "52-week range",
      value:
        s.low_52w != null && s.high_52w != null
          ? `${formatNumber(s.low_52w)} – ${formatNumber(s.high_52w)}`
          : DASH,
    },
    {
      label: "Last dividend",
      value: s.last_dividend ? formatPrice(s.last_dividend, s.currency) : DASH,
      tip: "Last dividend amount reported by the provider. Yield isn't computed because the payment frequency isn't available.",
    },
  ];
}

export default function KeyMetrics({
  snapshot,
  loading,
  error,
}: {
  snapshot: MarketSnapshot | null;
  loading: boolean;
  error: string | null;
}) {
  if (loading) {
    return (
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-[68px] rounded-lg" />
        ))}
      </div>
    );
  }
  if (!snapshot) {
    return (
      <p className="rounded-lg border border-dashed border-border px-4 py-3 text-sm text-muted-foreground">
        Market metrics unavailable{error ? `: ${error}` : "."}
      </p>
    );
  }
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
      {buildMetrics(snapshot).map((metric) => (
        <div key={metric.label} className="rounded-lg border border-border bg-card px-3 py-2.5">
          <dt className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            {metric.label}
            {metric.tip && <InfoTip label={metric.label}>{metric.tip}</InfoTip>}
          </dt>
          <dd className="mt-1 flex items-baseline gap-1.5">
            <span className="font-mono text-[15px] font-semibold tabular-nums text-foreground">{metric.value}</span>
            {metric.sub && metric.value !== DASH && (
              <span className="text-[10px] text-muted-foreground">{metric.sub}</span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
