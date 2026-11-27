import { InfoTip, Panel, Unavailable } from "../primitives";

const INDICATORS: { name: string; tip: string }[] = [
  { name: "RSI", tip: "Relative Strength Index: momentum oscillator from 0–100. Above 70 is often read as overbought, below 30 as oversold." },
  { name: "MACD", tip: "Moving Average Convergence Divergence: difference between 12- and 26-day EMAs, compared to its 9-day signal line." },
  { name: "Moving averages", tip: "Average closing price over a window (e.g. 50 or 200 days) used to identify trend direction." },
  { name: "Volatility", tip: "How much the price varies, usually the annualized standard deviation of daily returns." },
];

export default function TechnicalTab() {
  return (
    <div className="space-y-4">
      <Unavailable title="Technical analysis isn't part of the current agent workflow">
        The investment pipeline runs news, financial, risk and recommendation agents. No agent computes technical
        indicators yet, so none are shown here.
      </Unavailable>
      <Panel title="Planned indicators">
        <ul className="flex flex-wrap gap-2">
          {INDICATORS.map((indicator) => (
            <li key={indicator.name} className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs text-muted-foreground">
              {indicator.name}
              <InfoTip label={indicator.name}>{indicator.tip}</InfoTip>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
