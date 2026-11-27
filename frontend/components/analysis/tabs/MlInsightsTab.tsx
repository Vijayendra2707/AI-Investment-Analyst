import { FlaskConical } from "lucide-react";

import { Badge, Note, Panel, Unavailable } from "../primitives";

/**
 * Reusable quantitative-signal panel. The ranking model lives in ML/ and is
 * not served by the API yet, so this renders model context and an honest
 * "no signal" state. When an endpoint exists, pass `signal`.
 */
export interface RankingSignal {
  modelName: string;
  horizonDays: number;
  universe: string;
  /** 0-100 percentile within the universe, only if computed cross-sectionally */
  percentile: number | null;
  predictedAt: string;
}

const MODEL_FACTS: { label: string; value: string }[] = [
  { label: "Model", value: "XGBoost ranking model" },
  { label: "Target", value: "Relative performance vs. own market benchmark" },
  { label: "Horizon", value: "20 trading days" },
  { label: "Markets", value: "US and India universes" },
  { label: "Validation", value: "Expanding walk-forward with purged overlapping windows" },
];

export default function MlInsightsTab({ ticker, signal = null }: { ticker: string | null; signal?: RankingSignal | null }) {
  return (
    <div className="space-y-4">
      <Panel
        title={
          <span className="inline-flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-primary" />
            Quantitative ranking signal
          </span>
        }
        action={<Badge tone="warning">Experimental</Badge>}
      >
        {signal ? (
          <dl className="grid gap-3 sm:grid-cols-2">
            <div>
              <dt className="text-xs text-muted-foreground">Relative rank (percentile in universe)</dt>
              <dd className="font-mono text-lg font-semibold tabular-nums">
                {signal.percentile != null ? `${signal.percentile.toFixed(0)}th` : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Predicted at</dt>
              <dd className="text-sm">{signal.predictedAt}</dd>
            </div>
          </dl>
        ) : (
          <Unavailable title={`No ML signal available${ticker ? ` for ${ticker}` : ""}`}>
            The ranking model is being developed in the ML pipeline and isn&apos;t connected to the API yet. No prediction
            has been generated for this analysis.
          </Unavailable>
        )}
      </Panel>

      <Panel title="Model methodology">
        <dl className="divide-y divide-border">
          {MODEL_FACTS.map((fact) => (
            <div key={fact.label} className="flex flex-col gap-0.5 py-2 text-sm sm:flex-row sm:justify-between sm:gap-4">
              <dt className="text-muted-foreground">{fact.label}</dt>
              <dd className="text-foreground sm:text-right">{fact.value}</dd>
            </div>
          ))}
        </dl>
      </Panel>

      <Panel title="Limitations">
        <ul className="list-disc space-y-1.5 pl-4 text-sm text-foreground/90">
          <li>Scores rank stocks relative to each other; they are not probabilities, confidence levels or return forecasts.</li>
          <li>The model does not produce buy or sell recommendations.</li>
          <li>Rankings are only comparable within the same market universe and date.</li>
          <li>Stocks outside the training universe receive no signal.</li>
        </ul>
      </Panel>

      <Note>Model details reflect ML/configs in this repository and will update once a prediction endpoint is available.</Note>
    </div>
  );
}
