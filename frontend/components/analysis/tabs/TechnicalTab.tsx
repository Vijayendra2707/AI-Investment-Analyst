"use client";

import { Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { Badge, InfoTip, Note, Panel, Skeleton, Unavailable } from "../primitives";
import { useTechnicals } from "@/hooks/useMarketData";
import { DASH, formatDate, formatNumber, formatPrice, formatRatioPercent, formatSignedPercent } from "@/lib/format";
import { cn } from "@/lib/utils";
import { TechnicalPoint, Technicals } from "@/types/analysis";

const TOOLTIP_STYLE = {
  background: "var(--popover)",
  border: "1px solid var(--border)",
  borderRadius: 6,
  fontSize: 12,
  color: "var(--popover-foreground)",
};

const AXIS = { fill: "var(--muted-foreground)", fontSize: 11 };

function tone(value: string) {
  if (["Uptrend", "Oversold", "Low"].includes(value)) return "positive" as const;
  if (["Downtrend", "Overbought", "Elevated"].includes(value)) return value === "Downtrend" ? ("negative" as const) : ("warning" as const);
  return "neutral" as const;
}

const pct = (v: number | null) => (v == null ? DASH : formatSignedPercent(v * 100, 1));

function Stat({ label, value, tip, sub }: { label: string; value: string; tip?: string; sub?: string }) {
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2.5">
      <dt className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {label}
        {tip && <InfoTip label={label}>{tip}</InfoTip>}
      </dt>
      <dd className="mt-1 font-mono text-[15px] font-semibold tabular-nums text-foreground">{value}</dd>
      {sub && <p className="mt-0.5 text-[11px] text-muted-foreground">{sub}</p>}
    </div>
  );
}

function PriceChart({ series, currency }: { series: TechnicalPoint[]; currency: string | null }) {
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={series} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="date" tickFormatter={(d: string) => formatDate(d, false)} tick={AXIS} axisLine={false} tickLine={false} minTickGap={40} />
          <YAxis domain={["auto", "auto"]} tick={AXIS} axisLine={false} tickLine={false} width={52} orientation="right" tickFormatter={(v: number) => formatNumber(v, 0)} />
          <Tooltip contentStyle={TOOLTIP_STYLE} labelFormatter={(d) => formatDate(String(d))} formatter={(v, name) => [formatPrice(Number(v), currency), name]} />
          <Line dataKey="bollinger_upper" name="Upper band" stroke="var(--muted-foreground)" strokeOpacity={0.4} strokeDasharray="3 3" dot={false} isAnimationActive={false} />
          <Line dataKey="bollinger_lower" name="Lower band" stroke="var(--muted-foreground)" strokeOpacity={0.4} strokeDasharray="3 3" dot={false} isAnimationActive={false} />
          <Line dataKey="close" name="Close" stroke="var(--foreground)" strokeWidth={1.5} dot={false} isAnimationActive={false} />
          <Line dataKey="sma_50" name="50-day avg" stroke="var(--chart-1)" strokeWidth={1.5} dot={false} isAnimationActive={false} />
          <Line dataKey="sma_200" name="200-day avg" stroke="var(--chart-3)" strokeWidth={1.5} dot={false} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

function RsiChart({ series }: { series: TechnicalPoint[] }) {
  return (
    <div className="h-32 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={series} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
          <XAxis dataKey="date" hide />
          <YAxis domain={[0, 100]} ticks={[30, 50, 70]} tick={AXIS} axisLine={false} tickLine={false} width={52} orientation="right" />
          <ReferenceLine y={70} stroke="var(--negative)" strokeDasharray="3 3" strokeOpacity={0.6} />
          <ReferenceLine y={30} stroke="var(--positive)" strokeDasharray="3 3" strokeOpacity={0.6} />
          <Tooltip contentStyle={TOOLTIP_STYLE} labelFormatter={(d) => formatDate(String(d))} formatter={(v) => [Number(v).toFixed(1), "RSI"]} />
          <Line dataKey="rsi_14" stroke="var(--chart-2)" strokeWidth={1.5} dot={false} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

function MacdChart({ series }: { series: TechnicalPoint[] }) {
  return (
    <div className="h-32 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={series} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
          <XAxis dataKey="date" hide />
          <YAxis tick={AXIS} axisLine={false} tickLine={false} width={52} orientation="right" tickFormatter={(v: number) => formatNumber(v, 1)} />
          <ReferenceLine y={0} stroke="var(--border)" />
          <Tooltip contentStyle={TOOLTIP_STYLE} labelFormatter={(d) => formatDate(String(d))} formatter={(v, name) => [Number(v).toFixed(2), name]} />
          <Bar dataKey="macd_histogram" name="Histogram" fill="var(--chart-5)" isAnimationActive={false} />
          <Line dataKey="macd" name="MACD" stroke="var(--chart-1)" strokeWidth={1.25} dot={false} isAnimationActive={false} />
          <Line dataKey="macd_signal" name="Signal" stroke="var(--chart-3)" strokeWidth={1.25} dot={false} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

function Content({ data, currency }: { data: Technicals; currency: string | null }) {
  const i = data.indicators;
  return (
    <div className="space-y-4">
      <Panel
        title="Technical picture"
        description={`Daily prices to ${formatDate(data.as_of)} · ${data.source} · describes recent price behaviour, not a forecast`}
      >
        <div className="mb-3 flex flex-wrap gap-1.5">
          <Badge tone={tone(data.trend)}>Trend: {data.trend}</Badge>
          <Badge tone={tone(data.momentum)}>Momentum: {data.momentum}</Badge>
          <Badge tone={tone(data.volatility)}>Volatility: {data.volatility}</Badge>
        </div>
        <p className="text-sm leading-relaxed text-foreground/90">{data.summary}</p>
        {data.signals.length > 0 && (
          <ul className="mt-3 space-y-1.5">
            {data.signals.map((s) => (
              <li key={s.indicator + s.observation} className="flex gap-2.5 text-sm leading-relaxed">
                <span
                  className={cn(
                    "mt-2 h-1.5 w-1.5 shrink-0 rounded-full",
                    s.tone === "positive" && "bg-positive",
                    s.tone === "negative" && "bg-negative",
                    s.tone === "warning" && "bg-warning",
                    s.tone === "neutral" && "bg-muted-foreground/60"
                  )}
                />
                <span>
                  <span className="font-medium text-foreground">{s.indicator}: </span>
                  <span className="text-foreground/90">{s.observation}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="RSI (14)" value={i.rsi_14 == null ? DASH : i.rsi_14.toFixed(0)} tip="Relative Strength Index: 0–100 momentum gauge. Above 70 is often called overbought, below 30 oversold." sub={data.momentum} />
        <Stat label="MACD hist." value={formatNumber(i.macd_histogram, 2)} tip="MACD (12/26-day EMA difference) minus its 9-day signal line. Positive means short-term momentum is above its recent average." sub={i.macd_recent_crossover ? `${i.macd_recent_crossover} cross this week` : undefined} />
        <Stat label="vs 50-day" value={pct(i.price_vs_sma_50)} tip="Price relative to its 50-day simple moving average." sub={formatPrice(i.sma_50, currency)} />
        <Stat label="vs 200-day" value={pct(i.price_vs_sma_200)} tip="Price relative to its 200-day simple moving average, a common long-term trend line." sub={formatPrice(i.sma_200, currency)} />
        <Stat label="ATR (14)" value={i.atr_percent == null ? DASH : formatRatioPercent(i.atr_percent)} tip="Average True Range: typical daily trading range as a share of price." sub={formatPrice(i.atr_14, currency)} />
        <Stat label="Volatility 20d" value={i.volatility_20d == null ? DASH : formatRatioPercent(i.volatility_20d, 0)} tip="Annualized standard deviation of daily returns over 20 sessions, compared with its typical level over the past year." sub={i.volatility_typical_1y == null ? undefined : `typical ${formatRatioPercent(i.volatility_typical_1y, 0)}`} />
      </dl>

      <Panel title="Price, moving averages and Bollinger Bands" description="Last 12 months · close, 50-day and 200-day averages, 20-day ±2σ bands">
        <PriceChart series={data.series} currency={currency} />
        <div className="mt-2 flex flex-wrap gap-4 text-[11px] text-muted-foreground">
          <span><span className="mr-1 inline-block h-0.5 w-3 bg-foreground align-middle" />Close</span>
          <span><span className="mr-1 inline-block h-0.5 w-3 bg-chart-1 align-middle" />50-day</span>
          <span><span className="mr-1 inline-block h-0.5 w-3 bg-chart-3 align-middle" />200-day</span>
          <span><span className="mr-1 inline-block h-0.5 w-3 border-t border-dashed border-muted-foreground align-middle" />Bollinger Bands</span>
        </div>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="RSI (14)" description="Dashed lines at 70 (overbought) and 30 (oversold)">
          <RsiChart series={data.series} />
        </Panel>
        <Panel title="MACD (12, 26, 9)" description="Bars: histogram · lines: MACD and signal">
          <MacdChart series={data.series} />
        </Panel>
      </div>

      <Panel title="Levels and returns">
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          {[
            ["Support (20 / 60 days)", `${formatPrice(i.support_20d, currency)} / ${formatPrice(i.support_60d, currency)}`],
            ["Resistance (20 / 60 days)", `${formatPrice(i.resistance_20d, currency)} / ${formatPrice(i.resistance_60d, currency)}`],
            ["52-week range", `${formatPrice(i.low_52w, currency)} – ${formatPrice(i.high_52w, currency)}`],
            ["From 52-week high / low", `${pct(i.from_52w_high)} / ${pct(i.from_52w_low)}`],
            ["Return 1M / 3M / 6M", `${pct(i.return_1m)} / ${pct(i.return_3m)} / ${pct(i.return_6m)}`],
            ["Volume (20d vs 50d avg)", i.volume_ratio_20_50 == null ? DASH : `${i.volume_ratio_20_50.toFixed(2)}x`],
          ].map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 border-b border-border py-1.5 last:border-0">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-mono text-xs tabular-nums text-foreground">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-[11px] text-muted-foreground">Support and resistance are the lowest low and highest high over the window, not predicted levels.</p>
      </Panel>

      <Note>
        Technical indicators summarise past price and volume behaviour. They are inputs to the research agents, not trading
        signals or forecasts.
      </Note>
    </div>
  );
}

export default function TechnicalTab({ ticker, currency = null }: { ticker: string | null; currency?: string | null }) {
  const { data, error, loading } = useTechnicals(ticker);

  if (!ticker) {
    return <Unavailable title="Technical analysis unavailable">This company has no listed ticker.</Unavailable>;
  }
  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-36 w-full rounded-xl" />
        <Skeleton className="h-72 w-full rounded-xl" />
      </div>
    );
  }
  if (!data) {
    return <Unavailable title="Technical analysis unavailable">{error ?? "No price history was returned."}</Unavailable>;
  }
  return <Content data={data} currency={currency} />;
}
