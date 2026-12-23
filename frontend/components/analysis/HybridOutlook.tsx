import { ArrowLeftRight, CheckCircle2, CircleDashed, FlaskConical, Scale, TriangleAlert } from "lucide-react";

import { Badge, BulletList, InfoTip, Panel, Prose } from "./primitives";
import { cn } from "@/lib/utils";
import { Agreement, HybridRecommendation, MlEvidence, MlOutlook } from "@/types/analysis";

const HORIZON_NAMES: Record<string, string> = { "1M": "1 month", "3M": "3 months", "6M": "6 months", "12M": "12 months" };

export function outlookTone(value: string) {
  const v = value.toUpperCase();
  if (v.includes("BUY")) return "positive" as const;
  if (v.includes("SELL")) return "negative" as const;
  return "warning" as const;
}

const ML_LABEL: Record<MlOutlook, string> = {
  favorable: "Favorable (top third of market)",
  neutral: "Neutral (middle third)",
  unfavorable: "Unfavorable (bottom third)",
  mixed: "Mixed across horizons",
  unavailable: "Unavailable",
};

const AGREEMENT_META: Record<Agreement, { tone: "positive" | "negative" | "warning" | "neutral"; icon: typeof CheckCircle2; text: string }> = {
  Aligned: { tone: "positive", icon: CheckCircle2, text: "The ML ranking points the same way as the research view." },
  Conflicting: { tone: "negative", icon: ArrowLeftRight, text: "The ML ranking points the opposite way to the research view." },
  Mixed: { tone: "warning", icon: Scale, text: "The ML ranking and the research view only partly agree." },
  Unavailable: { tone: "neutral", icon: CircleDashed, text: "No eligible ML evidence for this horizon, so the outlook rests on the research view." },
};

/** Compact, user-facing version of an exclusion reason. */
function shortReason(reason?: string) {
  if (!reason) return "Not used";
  if (reason.includes("doesn't match")) return "Not used: different time horizon from this outlook";
  if (reason.includes("stale")) return "Not used: prediction is out of date";
  if (reason.includes("No edge")) return "Not used: model showed no out-of-sample edge";
  if (reason.includes("Weak evidence")) return "Not used: evidence too weak";
  return `Not used: ${reason}`;
}

function EvidenceRow({ e }: { e: MlEvidence }) {
  return (
    <li className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
      <span className="w-16 font-medium text-foreground">{HORIZON_NAMES[e.horizon] ?? e.horizon}</span>
      <span className="font-mono tabular-nums text-foreground">
        {e.rank} of {e.universe_size} ({e.percentile.toFixed(0)}th pct)
      </span>
      <Badge tone={e.status === "validated" ? "positive" : "neutral"}>{e.status_label}</Badge>
      {e.emphasis === "secondary" && <span className="text-muted-foreground">lower weight</span>}
      {e.holdout_ic != null && <span className="text-muted-foreground">holdout IC {e.holdout_ic.toFixed(3)}</span>}
    </li>
  );
}

/** Research view + ML view + agreement + hybrid thesis (Overview tab). */
export default function HybridOutlook({ hybrid }: { hybrid: HybridRecommendation }) {
  const agreement = AGREEMENT_META[hybrid.agreement];
  const AgreementIcon = agreement.icon;
  const changed = hybrid.outlook.toUpperCase() !== hybrid.fundamental_outlook.recommendation.toUpperCase();

  return (
    <Panel
      title="Investment outlook"
      description="Research-only view combining fundamental, news and risk analysis with eligible ML ranking evidence. Not financial advice."
      action={
        <div className="flex items-center gap-1.5">
          <Badge tone={outlookTone(hybrid.outlook)} className="px-2 py-1 text-xs font-semibold">
            {hybrid.outlook}
          </Badge>
          <Badge>{hybrid.investment_horizon}</Badge>
        </div>
      }
    >
      <div className="grid gap-3 md:grid-cols-3">
        <div className="rounded-lg border border-border p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Agent research view</p>
          <Badge tone={outlookTone(hybrid.fundamental_outlook.recommendation)} className="mt-2">
            {hybrid.fundamental_outlook.recommendation}
          </Badge>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">News, financials and risk agents</p>
        </div>
        <div className="rounded-lg border border-border p-3">
          <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <FlaskConical className="h-3 w-3" /> ML quantitative view
            <InfoTip label="ML view">
              Based on where the stock ranks among same-market peers on expected return vs the market benchmark. Uses only
              Validated or Promising models matching the {hybrid.investment_horizon.toLowerCase()} horizon. Ranks are not
              probabilities or return forecasts.
            </InfoTip>
          </p>
          <p className={cn("mt-2 text-sm font-medium", hybrid.ml_outlook.outlook === "unavailable" ? "text-muted-foreground" : "text-foreground")}>
            {ML_LABEL[hybrid.ml_outlook.outlook]}
          </p>
          {hybrid.ml_evidence_used.length > 0 ? (
            <ul className="mt-2 space-y-1">
              {hybrid.ml_evidence_used.map((e) => (
                <EvidenceRow key={e.horizon} e={e} />
              ))}
            </ul>
          ) : hybrid.ml_evidence_excluded.length > 0 ? (
            <div className="mt-2">
              <p className="text-xs text-muted-foreground">
                No ML model is eligible for a {hybrid.investment_horizon.toLowerCase()} outlook
                {hybrid.ml_outlook.market ? ` on ${hybrid.ml_outlook.market} stocks` : ""}. Ranks for reference only:
              </p>
              <ul className="mt-1.5 space-y-1.5">
                {hybrid.ml_evidence_excluded.map((e) => (
                  <li key={e.horizon} className="text-xs">
                    <span className="flex flex-wrap items-center gap-x-2">
                      <span className="w-16 font-medium text-muted-foreground">{HORIZON_NAMES[e.horizon] ?? e.horizon}</span>
                      <span className="font-mono tabular-nums text-muted-foreground">{e.percentile.toFixed(0)}th pct</span>
                      <Badge>{e.status_label}</Badge>
                    </span>
                    <span className="block pl-16 text-[11px] text-muted-foreground/80">{shortReason(e.reason)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="mt-1 text-xs text-muted-foreground">{hybrid.ml_outlook.summary}</p>
          )}
        </div>
        <div className="rounded-lg border border-border p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Agreement</p>
          <p className="mt-2 flex items-center gap-1.5">
            <AgreementIcon
              className={cn(
                "h-4 w-4",
                agreement.tone === "positive" && "text-positive",
                agreement.tone === "negative" && "text-negative",
                agreement.tone === "warning" && "text-warning",
                agreement.tone === "neutral" && "text-muted-foreground"
              )}
            />
            <span className="text-sm font-semibold text-foreground">{hybrid.agreement}</span>
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{agreement.text}</p>
        </div>
      </div>

      <div className="mt-4 space-y-3">
        <div>
          <p className="mb-1 text-xs font-semibold text-foreground">Hybrid thesis</p>
          <Prose>{hybrid.thesis ?? hybrid.fundamental_outlook.summary ?? ""}</Prose>
        </div>
        {hybrid.reasoning && (
          <div>
            <p className="mb-1 text-xs font-semibold text-foreground">
              How the evidence was weighed{changed && ` (outlook changed from ${hybrid.fundamental_outlook.recommendation})`}
            </p>
            <Prose>{hybrid.reasoning}</Prose>
          </div>
        )}
        {hybrid.disagreement_explanation && (
          <div className="rounded-lg border border-warning/30 bg-warning/5 p-3">
            <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <TriangleAlert className="h-3.5 w-3.5 text-warning" /> Why the research and ML views differ
            </p>
            <Prose>{hybrid.disagreement_explanation}</Prose>
          </div>
        )}
        {hybrid.synthesis === "failed" && (
          <p className="text-xs text-muted-foreground">The synthesis step failed; the outlook shown is the research view.</p>
        )}
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div>
          <p className="mb-2 text-xs font-semibold text-foreground">Key risks</p>
          <BulletList items={hybrid.key_risks} tone="negative" />
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold text-foreground">Evidence and limitations</p>
          <ul className="space-y-1.5 text-xs leading-relaxed text-muted-foreground">
            {hybrid.ml_evidence_excluded.length > 0 && (
              <li>
                ML not used:{" "}
                {hybrid.ml_evidence_excluded.map((e) => `${HORIZON_NAMES[e.horizon] ?? e.horizon} (${e.status_label})`).join(", ")}
                . See the ML Insights tab for reasons.
              </li>
            )}
            <li>Technical analysis: {hybrid.technical_analysis.toLowerCase()}.</li>
            {hybrid.model_limitations.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </div>
      </div>
    </Panel>
  );
}
