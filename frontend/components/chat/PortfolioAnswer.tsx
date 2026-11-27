"use client";

import Link from "next/link";
import { Briefcase } from "lucide-react";

import { Badge, BulletList, InfoTip, Note, Panel, Prose, Unavailable } from "@/components/analysis/primitives";
import { formatPrice, formatSigned, formatSignedPercent, trendClass } from "@/lib/format";
import { cn } from "@/lib/utils";

// Mirrors services/portfolio_analysis.py
interface Position {
  ticker: string;
  name: string | null;
  sector: string | null;
  weight_pct: number | null;
  market_value: number | null;
  unrealized_pnl: number | null;
  unrealized_pnl_pct: number | null;
  day_change_pct: number | null;
  pe_ratio: number | null;
  beta: number | null;
}

interface CurrencyGroup {
  currency: string;
  holdings: number;
  market_value: number | null;
  cost_basis: number | null;
  unrealized_pnl: number | null;
  unrealized_pnl_pct: number | null;
  day_change_value: number | null;
  largest_position_pct: number | null;
  effective_number_of_holdings: number | null;
  sector_weights_pct: Record<string, number>;
  positions: Position[];
}

interface Analysis {
  overview: string;
  performance: string;
  diversification: string;
  concentration_risks: string[];
  strengths: string[];
  risks: string[];
  considerations: string[];
  data_gaps: string[];
}

export interface PortfolioResponse {
  empty: boolean;
  message?: string;
  metrics?: {
    total_holdings: number;
    currencies: string[];
    groups: CurrencyGroup[];
    unpriced_holdings: string[];
  };
  analysis?: Analysis | null;
  analysis_error?: string | null;
}

export function isPortfolioResponse(value: unknown): value is PortfolioResponse {
  return typeof value === "object" && value !== null && "empty" in value;
}

function SectorBar({ weights }: { weights: Record<string, number> }) {
  const entries = Object.entries(weights);
  const colors = ["bg-chart-1", "bg-chart-2", "bg-chart-3", "bg-chart-4", "bg-chart-5"];
  return (
    <div>
      <div className="flex h-2 overflow-hidden rounded-full bg-muted" role="img" aria-label="Sector weights">
        {entries.map(([sector, w], i) => (
          <div key={sector} className={colors[i % colors.length]} style={{ width: `${w}%` }} />
        ))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {entries.map(([sector, w], i) => (
          <li key={sector} className="flex items-center gap-1.5 text-muted-foreground">
            <span className={cn("h-2 w-2 rounded-sm", colors[i % colors.length])} aria-hidden />
            {sector} <span className="font-mono tabular-nums text-foreground">{w.toFixed(1)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function GroupPanel({ group }: { group: CurrencyGroup }) {
  const stats = [
    { label: "Market value", value: formatPrice(group.market_value, group.currency) },
    {
      label: "Unrealized P&L",
      value: `${formatSigned(group.unrealized_pnl)} (${formatSignedPercent(group.unrealized_pnl_pct, 1)})`,
      tone: trendClass(group.unrealized_pnl),
    },
    { label: "Largest position", value: group.largest_position_pct != null ? `${group.largest_position_pct.toFixed(1)}%` : "—" },
    {
      label: "Effective holdings",
      value: group.effective_number_of_holdings != null ? group.effective_number_of_holdings.toFixed(1) : "—",
      tip: "1 ÷ sum of squared weights: how many equally sized positions this concentration is equivalent to.",
    },
  ];

  return (
    <Panel title={`${group.currency} holdings`} description={`${group.holdings} position${group.holdings === 1 ? "" : "s"} · weights within ${group.currency}`}>
      <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-lg border border-border px-3 py-2">
            <dt className="flex items-center gap-1 text-[11px] uppercase tracking-wide text-muted-foreground">
              {s.label}
              {s.tip && <InfoTip label={s.label}>{s.tip}</InfoTip>}
            </dt>
            <dd className={cn("mt-0.5 font-mono text-sm font-semibold tabular-nums text-foreground", s.tone)}>{s.value}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-4">
        <SectorBar weights={group.sector_weights_pct} />
      </div>

      <div className="-mx-4 mt-4 overflow-x-auto px-4 sm:-mx-5 sm:px-5">
        <table className="w-full min-w-[480px] text-xs">
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              <th scope="col" className="py-2 text-left font-medium">Holding</th>
              <th scope="col" className="py-2 text-right font-medium">Weight</th>
              <th scope="col" className="py-2 text-right font-medium">Unrealized</th>
              <th scope="col" className="py-2 text-right font-medium">Day</th>
              <th scope="col" className="py-2 text-right font-medium">P/E</th>
              <th scope="col" className="py-2 text-right font-medium">Beta</th>
            </tr>
          </thead>
          <tbody>
            {group.positions.map((p) => (
              <tr key={p.ticker} className="border-b border-border last:border-0">
                <td className="py-2">
                  <span className="font-mono font-semibold text-foreground">{p.ticker}</span>
                  <span className="ml-2 text-muted-foreground">{p.sector ?? ""}</span>
                </td>
                <td className="py-2 text-right font-mono tabular-nums">{p.weight_pct != null ? `${p.weight_pct.toFixed(1)}%` : "—"}</td>
                <td className={cn("py-2 text-right font-mono tabular-nums", trendClass(p.unrealized_pnl_pct))}>
                  {formatSignedPercent(p.unrealized_pnl_pct, 1)}
                </td>
                <td className={cn("py-2 text-right font-mono tabular-nums", trendClass(p.day_change_pct))}>{formatSignedPercent(p.day_change_pct)}</td>
                <td className="py-2 text-right font-mono tabular-nums text-muted-foreground">{p.pe_ratio ?? "—"}</td>
                <td className="py-2 text-right font-mono tabular-nums text-muted-foreground">{p.beta ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

export default function PortfolioAnswer({ data }: { data: PortfolioResponse }) {
  if (data.empty) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed border-border px-5 py-5 sm:flex-row sm:items-center">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
          <Briefcase className="h-5 w-5" />
        </span>
        <div className="flex-1 text-sm">
          <p className="font-medium text-foreground">Your portfolio is empty</p>
          <p className="text-muted-foreground">Add the stocks you hold with their quantity and average cost, then ask again.</p>
        </div>
        <Link
          href="/portfolio"
          className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground outline-none hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring"
        >
          Add stocks
        </Link>
      </div>
    );
  }

  const metrics = data.metrics;
  const analysis = data.analysis;

  return (
    <article data-print-scope className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Portfolio analysis</p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-foreground">
            {metrics?.total_holdings ?? 0} holdings{metrics?.currencies.length ? ` · ${metrics.currencies.join(" + ")}` : ""}
          </h2>
        </div>
        <Link href="/portfolio" className="text-xs text-muted-foreground hover:text-foreground print:hidden">
          Edit holdings
        </Link>
      </div>

      {metrics?.groups.map((g) => <GroupPanel key={g.currency} group={g} />)}

      {metrics && metrics.unpriced_holdings.length > 0 && (
        <Note>No current price for {metrics.unpriced_holdings.join(", ")}; excluded from weights and totals.</Note>
      )}

      {analysis ? (
        <>
          <Panel title="Overview" description="Portfolio agent interpretation of the metrics above. Not financial advice.">
            <Prose>{analysis.overview}</Prose>
          </Panel>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Performance">
              <Prose>{analysis.performance}</Prose>
            </Panel>
            <Panel title="Diversification">
              <Prose>{analysis.diversification}</Prose>
            </Panel>
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <Panel title="Concentration">
              <BulletList items={analysis.concentration_risks} tone="warning" />
            </Panel>
            <Panel title="Strengths">
              <BulletList items={analysis.strengths} tone="positive" />
            </Panel>
            <Panel title="Risks">
              <BulletList items={analysis.risks} tone="negative" />
            </Panel>
          </div>
          <Panel title="Points to review" action={<Badge>Not advice</Badge>}>
            <BulletList items={analysis.considerations} />
          </Panel>
          {analysis.data_gaps.length > 0 && (
            <Panel title="Data limitations">
              <BulletList items={analysis.data_gaps} />
            </Panel>
          )}
        </>
      ) : (
        <Unavailable title="AI interpretation unavailable">{data.analysis_error ?? "The portfolio agent didn't return an analysis."}</Unavailable>
      )}

      <Note>
        Figures use your entered average cost and the latest available prices (Financial Modeling Prep or Yahoo Finance).
        Amounts in different currencies are not combined.
      </Note>
    </article>
  );
}
