"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, CircleDashed, FlaskConical } from "lucide-react";

import { Badge, InfoTip, Note, Panel, Skeleton, Unavailable } from "../primitives";
import { useMlSignal } from "@/hooks/useMarketData";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { HybridRecommendation } from "@/types/analysis";
import { HORIZON_GROUPS, HORIZON_LABELS, HorizonKey, MlModelInfo, MlPrediction, SignalStatus } from "@/types/ml";

// Plain-language names for model features (ML/src/feature_engineering.py)
const FEATURE_LABELS: Record<string, string> = {
  ret_5: "1-week return", ret_21: "1-month return", ret_63: "3-month return", ret_126: "6-month return",
  ret_252: "12-month return", mom_12_1: "12-1 month momentum", excess_21: "1-month return vs market",
  excess_63: "3-month return vs market", excess_126: "6-month return vs market", vol_21: "1-month volatility",
  vol_63: "3-month volatility", vol_ratio_21_63: "Recent vs 3-month volatility", downside_vol_63: "Downside volatility",
  beta_126: "Beta (6 months)", corr_126: "Correlation with market", dist_52w_high: "Distance from 52-week high",
  dist_52w_low: "Distance from 52-week low", price_sma50: "Price vs 50-day average", price_sma200: "Price vs 200-day average",
  sma50_sma200: "50-day vs 200-day average", rsi_14: "RSI (14)", max_drawdown_63: "3-month drawdown",
  volume_ratio_21_63: "Recent vs 3-month volume", log_dollar_volume_21: "Trading value (size/liquidity)",
};

const MODEL_LABELS: Record<string, string> = {
  simple_momentum_rank: "Momentum baseline (12-1 month)",
  ridge_regression: "Ridge regression",
  xgboost: "XGBoost",
  blend: "Ridge + XGBoost blend",
};

export const STATUS_META: Record<SignalStatus, { label: string; tone: "positive" | "warning" | "neutral"; text: string }> = {
  validated: {
    label: "Validated",
    tone: "positive",
    text: "Passed every acceptance gate out of sample: positive rank correlation across walk-forward years, above the momentum baseline, and positive in the held-out year after costs.",
  },
  promising: {
    label: "Promising",
    tone: "positive",
    text: "Passed every acceptance gate, but the held-out year contains very few independent periods at this horizon, so the evidence is thin. Treat as promising, not proven.",
  },
  weak_evidence: {
    label: "Weak evidence",
    tone: "warning",
    text: "Positive out-of-sample rank correlation, but it didn't clear every gate (size, baseline or after-cost return). Use as a weak tilt, not a signal.",
  },
  no_edge: {
    label: "No edge",
    tone: "neutral",
    text: "No consistent out-of-sample predictive power. The ranking is shown for transparency only.",
  },
};

function StatusIcon({ status, className }: { status: SignalStatus; className?: string }) {
  if (status === "validated") return <CheckCircle2 className={cn("text-positive", className)} />;
  if (status === "promising") return <CheckCircle2 className={cn("text-positive/70", className)} />;
  if (status === "weak_evidence") return <AlertTriangle className={cn("text-warning", className)} />;
  return <CircleDashed className={cn("text-muted-foreground", className)} />;
}

function defaultHorizon(model: MlModelInfo, market: string): HorizonKey {
  const order: HorizonKey[] = ["3M", "6M", "12M", "1M"];
  const available = order.filter((h) => model.horizons[h]);
  return (
    available.find((h) => model.horizons[h]?.status[market] === "validated") ??
    available.find((h) => model.horizons[h]?.status[market] === "promising") ??
    available.find((h) => model.horizons[h]?.status[market] === "weak_evidence") ??
    available[0] ??
    "3M"
  );
}

function usageFor(usage: HybridRecommendation | null, h: HorizonKey): { used: boolean; reason: string | null } | null {
  if (!usage) return null;
  if (usage.ml_evidence_used.some((e) => e.horizon === h)) return { used: true, reason: null };
  const excluded = usage.ml_evidence_excluded.find((e) => e.horizon === h);
  return { used: false, reason: excluded?.reason ?? null };
}

function HorizonCards({
  model,
  prediction,
  selected,
  onSelect,
  usage,
}: {
  model: MlModelInfo;
  prediction: MlPrediction;
  selected: HorizonKey;
  onSelect: (h: HorizonKey) => void;
  usage: HybridRecommendation | null;
}) {
  return (
    <div className="grid gap-4 md:grid-cols-[3fr_1fr]">
      {HORIZON_GROUPS.map((group) => (
        <div key={group.key}>
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {group.label} {group.key === "short_term" ? "(1–6 months)" : "(12 months)"}
          </p>
          <div className={cn("grid gap-2", group.horizons.length > 1 ? "grid-cols-3" : "grid-cols-1")}>
            {group.horizons.map((h) => {
              const info = model.horizons[h];
              const p = prediction.horizons[h];
              const status = info?.status[prediction.market];
              const active = selected === h;
              return (
                <button
                  key={h}
                  type="button"
                  disabled={!info || !p}
                  onClick={() => onSelect(h)}
                  aria-pressed={active}
                  className={cn(
                    "rounded-lg border px-3 py-2.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40",
                    active ? "border-primary/60 bg-primary/5" : "border-border hover:bg-accent/40"
                  )}
                >
                  <span className="flex items-center justify-between text-xs text-muted-foreground">
                    {HORIZON_LABELS[h]}
                    {status && <StatusIcon status={status} className="h-3.5 w-3.5" />}
                  </span>
                  <span
                    className={cn(
                      "mt-1 block font-mono text-lg font-semibold tabular-nums",
                      status === "no_edge" ? "text-muted-foreground" : "text-foreground"
                    )}
                  >
                    {p ? `${p.percentile.toFixed(0)}th` : "—"}
                  </span>
                  <span className="block text-[11px] text-muted-foreground">
                    {status ? STATUS_META[status].label : "Not trained"}
                  </span>
                  {usageFor(usage, h) && (
                    <span
                      className={cn(
                        "mt-1.5 inline-block rounded px-1.5 py-0.5 text-[10px] font-medium",
                        usageFor(usage, h)!.used ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground"
                      )}
                      title={usageFor(usage, h)!.reason ?? undefined}
                    >
                      {usageFor(usage, h)!.used ? "Used in outlook" : "Not used"}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function MlInsightsTab({ ticker, usage = null }: { ticker: string | null; usage?: HybridRecommendation | null }) {
  const { data, error, loading } = useMlSignal(ticker);
  const [chosen, setChosen] = useState<HorizonKey | null>(null);
  const prediction = data?.prediction;
  const model = data?.model;

  const selected = chosen ?? (model && prediction ? defaultHorizon(model, prediction.market) : "3M");
  const info = model?.horizons[selected];
  const horizon = prediction?.horizons[selected];
  const market = prediction?.market ?? "";
  const status = info?.status[market];
  const evaluation = info?.evaluation[market];
  const drivers = horizon?.drivers ?? [];
  const maxContribution = Math.max(...drivers.map((d) => Math.abs(d.contribution)), 1e-9);

  return (
    <div className="space-y-4">
      <Panel
        title={
          <span className="inline-flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-primary" />
            Quantitative ranking signals
          </span>
        }
        description="Where this stock ranks against its market peers on expected return relative to the market benchmark, by horizon"
        action={<Badge tone="warning">Experimental</Badge>}
      >
        {loading ? (
          <Skeleton className="h-40 w-full" />
        ) : !prediction || !model ? (
          <Unavailable title={`No ML signal${ticker ? ` for ${ticker}` : ""}`}>
            {error ?? "No prediction is available for this stock."} The models cover the 103 large-cap US and Indian
            stocks in the research universe.
          </Unavailable>
        ) : (
          <div className="space-y-4">
            <HorizonCards model={model} prediction={prediction} selected={selected} onSelect={setChosen} usage={usage} />

            {usage && (
              <div className="rounded-lg border border-border bg-card px-4 py-3 text-xs leading-relaxed">
                <p className="font-medium text-foreground">
                  Contribution to the {usage.investment_horizon.toLowerCase()} investment outlook
                </p>
                {usage.ml_evidence_used.length > 0 ? (
                  <p className="mt-0.5 text-muted-foreground">
                    Used: {usage.ml_evidence_used.map((e) => `${HORIZON_LABELS[e.horizon]} (${e.status_label}${e.emphasis === "secondary" ? ", lower weight" : ""})`).join(", ")}.
                  </p>
                ) : (
                  <p className="mt-0.5 text-muted-foreground">No ML horizon was eligible, so the outlook rests on the research agents.</p>
                )}
                {usage.ml_evidence_excluded.length > 0 && (
                  <ul className="mt-1 space-y-0.5 text-muted-foreground">
                    {usage.ml_evidence_excluded.map((e) => (
                      <li key={e.horizon}>
                        Not used, {HORIZON_LABELS[e.horizon]}: {e.reason}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {info && horizon && status && (
              <div className="space-y-4 rounded-lg border border-border p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
                      <StatusIcon status={status} className="h-4 w-4" />
                      {HORIZON_LABELS[selected]} outlook · {STATUS_META[status].label}
                    </p>
                    <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground">{STATUS_META[status].text}</p>
                  </div>
                  <Badge tone={STATUS_META[status].tone}>{MODEL_LABELS[info.selected_model] ?? info.selected_model}</Badge>
                </div>

                <dl className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <dt className="flex items-center gap-1 text-[11px] uppercase tracking-wide text-muted-foreground">
                      Rank in market
                      <InfoTip label="rank">
                        Position of the model score among {horizon.universe_size} {market} stocks on {formatDate(prediction.as_of)}.
                        Not a probability, confidence level or return forecast.
                      </InfoTip>
                    </dt>
                    <dd className="mt-0.5 font-mono text-sm font-semibold text-foreground">
                      {horizon.rank} of {horizon.universe_size} ({horizon.percentile.toFixed(0)}th percentile)
                    </dd>
                  </div>
                  <div>
                    <dt className="flex items-center gap-1 text-[11px] uppercase tracking-wide text-muted-foreground">
                      Out-of-sample IC
                      <InfoTip label="IC">
                        Rank correlation between scores and realised returns vs the market. 0 = no skill; 0.02–0.05 is
                        useful in practice. Walk-forward years, then the held-out year.
                      </InfoTip>
                    </dt>
                    <dd className="mt-0.5 font-mono text-sm text-foreground">
                      {(evaluation?.walk_forward_ics ?? []).map((ic) => (ic == null ? "—" : ic.toFixed(3))).join(" / ")}
                      {" · "}
                      <span className="font-semibold">{evaluation?.holdout_mean_ic?.toFixed(3) ?? "—"}</span>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">Data as of</dt>
                    <dd className="mt-0.5 text-sm text-foreground">
                      {formatDate(prediction.as_of)}
                      {model.stale && <Badge tone="warning" className="ml-2">Stale</Badge>}
                    </dd>
                  </div>
                </dl>

                {drivers.length > 0 && (
                  <div>
                    <p className="mb-2 flex items-center gap-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                      What moved this score
                      <InfoTip label="drivers">
                        How much each input pushed this stock&apos;s score up or down. The percentage is where the stock sits on
                        that input among its market peers. These explain the model, not the market.
                      </InfoTip>
                    </p>
                    <ul className="space-y-1.5">
                      {drivers.map((d) => (
                        <li key={d.feature} className="flex items-center gap-3 text-xs">
                          <span className="w-52 shrink-0 truncate text-foreground">
                            {FEATURE_LABELS[d.feature] ?? d.feature}
                            {d.cross_sectional_rank != null && (
                              <span className="ml-1.5 text-muted-foreground">{Math.round(d.cross_sectional_rank * 100)}%</span>
                            )}
                          </span>
                          <span className="relative h-1.5 flex-1 rounded-full bg-muted">
                            <span
                              className={cn("absolute top-0 h-full rounded-full", d.contribution >= 0 ? "left-1/2 bg-positive" : "right-1/2 bg-negative")}
                              style={{ width: `${(Math.abs(d.contribution) / maxContribution) * 50}%` }}
                            />
                          </span>
                          <span className={cn("w-16 text-right font-mono tabular-nums", d.contribution >= 0 ? "text-positive" : "text-negative")}>
                            {d.contribution >= 0 ? "+" : ""}
                            {d.contribution.toFixed(3)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Panel>

      <Panel title="How these signals are built">
        <dl className="divide-y divide-border text-sm">
          {[
            ["Horizons", "Short term: 1, 3 and 6 months · Long term: 12 months (21 / 63 / 126 / 252 trading days)"],
            ["Target", "Rank of each stock's return vs its market benchmark, scaled by its own volatility"],
            ["Inputs", "24 price, trend, risk and liquidity features, ranked against same-market peers each day"],
            ["Model choice", "Momentum, ridge, XGBoost or a blend: picked per horizon on walk-forward years only"],
            ["Validation", "Purged walk-forward test years, then one evaluation on the 2025 hold-out year"],
            ["Trained", model ? formatDate(model.trained_at) : "—"],
          ].map(([label, value]) => (
            <div key={label} className="flex flex-col gap-0.5 py-2 sm:flex-row sm:justify-between sm:gap-4">
              <dt className="shrink-0 text-muted-foreground">{label}</dt>
              <dd className="text-foreground sm:text-right">{value}</dd>
            </div>
          ))}
        </dl>
      </Panel>

      <Panel title="Limitations">
        <ul className="list-disc space-y-1.5 pl-4 text-sm text-foreground/90">
          <li>Ranks compare stocks with each other; they are not probabilities, confidence levels or return forecasts.</li>
          <li>The models don&apos;t produce buy or sell recommendations.</li>
          <li>Long horizons have few independent test periods, so their validation is statistically weaker.</li>
          <li>The universe is today&apos;s large caps, so historical results carry survivorship bias.</li>
          {model?.status_note && <li>{model.status_note}</li>}
        </ul>
      </Panel>

      <Note>Full evaluation: ML/reports/v1/evaluation.json. Refresh with python -m ML.src.data_collection, then python -m ML.src.predict.</Note>
    </div>
  );
}
