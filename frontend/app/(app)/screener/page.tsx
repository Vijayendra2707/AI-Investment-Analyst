"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, FlaskConical, Loader2, Sparkles, Star } from "lucide-react";

import { InfoTip, Note } from "@/components/analysis/primitives";
import { PageContainer, PageHeader } from "@/components/common/Page";
import { useStartAnalysis } from "@/components/providers/ConversationProvider";
import { useWatchlist } from "@/components/providers/WatchlistProvider";
import { DASH, formatCompact, formatDate, formatNumber, formatPrice, formatSignedPercent, trendClass } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getErrorMessage } from "@/services/auth";
import { getMlRankings } from "@/services/ml";
import { getScreener, ScreenerData, ScreenerRow } from "@/services/screener";
import { HORIZON_LABELS, HorizonKey, MlRankings } from "@/types/ml";
import { STATUS_META } from "@/components/analysis/tabs/MlInsightsTab";

type SortKey = "ticker" | "market_cap" | "pe_ratio" | "return_1m" | "return_3m" | "return_1y" | "volatility_3m" | "from_52w_high" | "ml_percentile";

type Row = ScreenerRow & { ml_percentile?: number | null };

const COLUMNS: { key: SortKey; label: string; tip?: string; className?: string }[] = [
  { key: "market_cap", label: "Mkt cap", tip: "In local currency (USD or INR); compare within one market.", className: "hidden lg:table-cell" },
  { key: "pe_ratio", label: "P/E", tip: "Trailing twelve months, from Yahoo Finance." },
  { key: "return_1m", label: "1M", tip: "Price return over the last 21 trading sessions." },
  { key: "return_3m", label: "3M", tip: "Price return over the last 63 trading sessions." },
  { key: "return_1y", label: "1Y", className: "hidden sm:table-cell" },
  { key: "volatility_3m", label: "Vol 3M", tip: "Annualized standard deviation of daily returns over 63 sessions.", className: "hidden md:table-cell" },
  { key: "from_52w_high", label: "vs 52W high", tip: "Distance of the latest close below the 1-year high.", className: "hidden md:table-cell" },
  { key: "ml_percentile", label: "ML rank", tip: "Experimental model's percentile within its market for the selected horizon (100 = highest). Not a probability or forecast; see the validation note above." },
];

const select =
  "h-9 rounded-lg border border-input bg-card px-2.5 text-sm text-foreground outline-none focus-visible:border-primary/60 focus-visible:ring-2 focus-visible:ring-primary/20";

function parseNum(v: string): number | null {
  if (v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export default function ScreenerPage() {
  const start = useStartAnalysis();
  const { has, add } = useWatchlist();

  const [data, setData] = useState<ScreenerData | null>(null);
  const [ml, setMl] = useState<MlRankings | null>(null);
  const [mlHorizon, setMlHorizon] = useState<HorizonKey>("3M");
  const [error, setError] = useState<string | null>(null);
  const [market, setMarket] = useState("all");
  const [sector, setSector] = useState("all");
  const [search, setSearch] = useState("");
  const [minReturn3m, setMinReturn3m] = useState("");
  const [maxPe, setMaxPe] = useState("");
  const [maxVol, setMaxVol] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "return_3m", dir: "desc" });
  const [adding, setAdding] = useState<string | null>(null);

  useEffect(() => {
    getScreener()
      .then(setData)
      .catch((err) => setError(getErrorMessage(err)));
  }, []);

  useEffect(() => {
    let cancelled = false;
    getMlRankings(mlHorizon)
      .then((r) => !cancelled && setMl(r))
      .catch(() => !cancelled && setMl(null));
    return () => {
      cancelled = true;
    };
  }, [mlHorizon]);

  const sectors = useMemo(
    () => [...new Set((data?.rows ?? []).map((r) => r.sector).filter(Boolean) as string[])].sort(),
    [data]
  );

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    const minR = parseNum(minReturn3m);
    const pe = parseNum(maxPe);
    const vol = parseNum(maxVol);
    const mlByTicker = new Map((ml?.rankings ?? []).map((p) => [p.ticker, p.percentile]));
    const merged: Row[] = (data?.rows ?? []).map((r) => ({ ...r, ml_percentile: mlByTicker.get(r.ticker) ?? null }));
    const filtered = merged.filter((r) => {
      if (market !== "all" && r.market !== market) return false;
      if (sector !== "all" && r.sector !== sector) return false;
      if (term && !`${r.ticker} ${r.name ?? ""} ${r.industry ?? ""}`.toLowerCase().includes(term)) return false;
      if (minR !== null && (r.return_3m == null || r.return_3m < minR)) return false;
      if (pe !== null && (r.pe_ratio == null || r.pe_ratio <= 0 || r.pe_ratio > pe)) return false;
      if (vol !== null && (r.volatility_3m == null || r.volatility_3m > vol)) return false;
      return true;
    });
    const dir = sort.dir === "asc" ? 1 : -1;
    return filtered.sort((a, b) => {
      if (sort.key === "ticker") return a.ticker.localeCompare(b.ticker) * dir;
      const av = a[sort.key];
      const bv = b[sort.key];
      if (av == null && bv == null) return 0;
      if (av == null) return 1; // missing values last
      if (bv == null) return -1;
      return (av - bv) * dir;
    });
  }, [data, ml, market, sector, search, minReturn3m, maxPe, maxVol, sort]);

  function toggleSort(key: SortKey) {
    setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: key === "ticker" ? "asc" : "desc" }));
  }

  function analyze(row: ScreenerRow) {
    void start(`Analyze ${row.name || row.ticker} (${row.ticker})`);
  }

  async function watch(row: ScreenerRow) {
    setAdding(row.ticker);
    try {
      await add({ ticker: row.ticker, company_name: row.name ?? null, exchange: row.market === "IN" ? "NSE" : null });
    } catch {
      // surfaced by button state; no-op
    } finally {
      setAdding(null);
    }
  }

  // Plain render helper (not a component) so header buttons keep focus across re-renders.
  function sortHeader({ key: k, label, tip, className }: { key: SortKey; label: string; tip?: string; className?: string }) {
    const active = sort.key === k;
    return (
      <th key={k} scope="col" aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"} className={cn("px-2 py-2.5 text-right font-medium", className)}>
        <span className="inline-flex items-center gap-1">
          {tip && <InfoTip label={label}>{tip}</InfoTip>}
          <button type="button" onClick={() => toggleSort(k)} className={cn("inline-flex items-center gap-0.5 rounded outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring", active && "text-foreground")}>
            {label}
            {active && (sort.dir === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
          </button>
        </span>
      </th>
    );
  }

  return (
    <PageContainer>
      <PageHeader
        title="Market Screener"
        description={`${data?.universe.description ?? "Research universe"} · ${data ? data.rows.length : "…"} stocks across US and India`}
      />

      <div className="mb-4 flex items-start gap-3 rounded-xl border border-border bg-card px-4 py-3">
        <FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
        <p className="text-xs leading-relaxed text-muted-foreground">
          {ml && ml.model.horizons[mlHorizon] ? (
            <>
              <span className="font-medium text-foreground">ML rank ({HORIZON_LABELS[mlHorizon]}) is experimental.</span>{" "}
              Validation:{" "}
              {Object.entries(ml.model.horizons[mlHorizon]!.status)
                .map(([m, st]) => `${m} ${STATUS_META[st].label.toLowerCase()} (holdout IC ${ml.model.horizons[mlHorizon]!.evaluation[m]?.holdout_mean_ic?.toFixed(3) ?? "—"})`)
                .join(", ")}
              . Ranks compare stocks within their market; they are not forecasts. Scores as of {Object.values(ml.model.as_of).join(" / ")}.
              <span className="ml-2 inline-flex rounded-md border border-border p-0.5 align-middle">
                {(["1M", "3M", "6M", "12M"] as HorizonKey[]).map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setMlHorizon(h)}
                    aria-pressed={mlHorizon === h}
                    className={cn(
                      "rounded px-1.5 py-0.5 text-[11px] font-medium",
                      mlHorizon === h ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {h}
                  </button>
                ))}
              </span>
            </>
          ) : (
            <>
              <span className="font-medium text-foreground">ML rankings unavailable.</span> Generate them with python -m
              ML.src.predict.
            </>
          )}
        </p>
      </div>

      <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search ticker, name, industry"
          aria-label="Search"
          className={cn(select, "lg:col-span-2")}
        />
        <select aria-label="Market" value={market} onChange={(e) => setMarket(e.target.value)} className={select}>
          <option value="all">All markets</option>
          <option value="US">United States</option>
          <option value="IN">India</option>
        </select>
        <select aria-label="Sector" value={sector} onChange={(e) => setSector(e.target.value)} className={select}>
          <option value="all">All sectors</option>
          {sectors.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <input type="number" inputMode="decimal" value={minReturn3m} onChange={(e) => setMinReturn3m(e.target.value)} placeholder="3M return ≥ %" aria-label="Minimum 3 month return percent" className={select} />
        <div className="grid grid-cols-2 gap-2">
          <input type="number" inputMode="decimal" value={maxPe} onChange={(e) => setMaxPe(e.target.value)} placeholder="P/E ≤" aria-label="Maximum P/E" className={select} />
          <input type="number" inputMode="decimal" value={maxVol} onChange={(e) => setMaxVol(e.target.value)} placeholder="Vol ≤ %" aria-label="Maximum volatility percent" className={select} />
        </div>
      </div>

      {error ? (
        <p role="alert" className="rounded-xl border border-negative/30 bg-negative/5 px-4 py-3 text-sm text-negative">
          Couldn&apos;t load screener: {error}
        </p>
      ) : !data ? (
        <div className="flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-6 text-sm text-muted-foreground" role="status">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          Loading market data for the universe. The first load can take up to 30 seconds; results are cached for an hour.
        </div>
      ) : (
        <>
          <p className="mb-2 text-xs text-muted-foreground">
            {rows.length} of {data.rows.length} stocks · {data.source} · updated {formatDate(data.generated_at)}
          </p>
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-muted-foreground">
                  <th scope="col" aria-sort={sort.key === "ticker" ? (sort.dir === "asc" ? "ascending" : "descending") : "none"} className="px-3 py-2.5 text-left font-medium">
                    <button type="button" onClick={() => toggleSort("ticker")} className="rounded outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                      Company
                    </button>
                  </th>
                  <th scope="col" className="px-2 py-2.5 text-right font-medium">Price</th>
                  {COLUMNS.map((c) => sortHeader(c))}
                  <th scope="col" className="px-2 py-2.5"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((r) => (
                  <tr key={r.ticker} className="hover:bg-accent/30">
                    <td className="px-3 py-2.5">
                      <p className="font-mono text-xs font-semibold text-foreground">{r.ticker}</p>
                      <p className="max-w-[180px] truncate text-[11px] text-muted-foreground">
                        {r.name ?? DASH} · {r.sector ?? DASH}
                      </p>
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-xs tabular-nums text-foreground">{formatPrice(r.price, r.currency)}</td>
                    <td className="hidden px-2 py-2.5 text-right font-mono text-xs tabular-nums text-muted-foreground lg:table-cell">{formatCompact(r.market_cap, r.currency)}</td>
                    <td className="px-2 py-2.5 text-right font-mono text-xs tabular-nums text-foreground">{formatNumber(r.pe_ratio, 1)}</td>
                    <td className={cn("px-2 py-2.5 text-right font-mono text-xs tabular-nums", trendClass(r.return_1m))}>{formatSignedPercent(r.return_1m, 1)}</td>
                    <td className={cn("px-2 py-2.5 text-right font-mono text-xs tabular-nums", trendClass(r.return_3m))}>{formatSignedPercent(r.return_3m, 1)}</td>
                    <td className={cn("hidden px-2 py-2.5 text-right font-mono text-xs tabular-nums sm:table-cell", trendClass(r.return_1y))}>{formatSignedPercent(r.return_1y, 1)}</td>
                    <td className="hidden px-2 py-2.5 text-right font-mono text-xs tabular-nums text-muted-foreground md:table-cell">
                      {r.volatility_3m != null ? `${r.volatility_3m.toFixed(1)}%` : DASH}
                    </td>
                    <td className="hidden px-2 py-2.5 text-right font-mono text-xs tabular-nums text-muted-foreground md:table-cell">{formatSignedPercent(r.from_52w_high, 1)}</td>
                    <td className="px-2 py-2.5 text-right font-mono text-xs tabular-nums text-muted-foreground">
                      {r.ml_percentile != null ? r.ml_percentile.toFixed(0) : DASH}
                    </td>
                    <td className="px-2 py-2.5">
                      <div className="flex justify-end gap-0.5">
                        <button type="button" onClick={() => analyze(r)} aria-label={`Analyze ${r.ticker}`} title="Run analysis" className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-primary">
                          <Sparkles className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => watch(r)}
                          disabled={has(r.ticker) || adding === r.ticker}
                          aria-label={has(r.ticker) ? `${r.ticker} is in your watchlist` : `Add ${r.ticker} to watchlist`}
                          title={has(r.ticker) ? "In watchlist" : "Add to watchlist"}
                          className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-100"
                        >
                          {adding === r.ticker ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Star className={cn("h-4 w-4", has(r.ticker) && "fill-current text-primary")} />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length === 0 && <p className="px-4 py-8 text-center text-sm text-muted-foreground">No stocks match these filters.</p>}
          </div>
          <div className="mt-3 space-y-1.5">
            {data.universe.survivorship_bias_warning && <Note>{data.universe.survivorship_bias_warning}</Note>}
            <Note>Screening results are descriptive metrics, not recommendations. Prices may be delayed.</Note>
          </div>
        </>
      )}
    </PageContainer>
  );
}
