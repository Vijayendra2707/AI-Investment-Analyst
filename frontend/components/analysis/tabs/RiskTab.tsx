import { Badge, BulletList, InfoTip, Panel, Prose, Unavailable } from "../primitives";
import { CompanyAnalysisView } from "@/lib/analysis-adapter";
import { cn } from "@/lib/utils";

function riskTone(level: string) {
  const v = level.toLowerCase();
  if (v.includes("very high") || v === "high") return "negative" as const;
  if (v.includes("moderate") || v.includes("medium")) return "warning" as const;
  if (v.includes("low")) return "positive" as const;
  return "neutral" as const;
}

function ScoreBar({ score }: { score: number }) {
  const clamped = Math.max(0, Math.min(100, score));
  const color = clamped >= 67 ? "bg-negative" : clamped >= 34 ? "bg-warning" : "bg-positive";
  return (
    <div className="flex items-center gap-3">
      <div
        className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={clamped}
        aria-label="Risk score"
      >
        <div className={cn("h-full rounded-full", color)} style={{ width: `${clamped}%` }} />
      </div>
      <span className="font-mono text-sm tabular-nums text-foreground">{clamped}/100</span>
    </div>
  );
}

export default function RiskTab({ view }: { view: CompanyAnalysisView }) {
  const risks = view.risks.data;
  const newsRisks = view.news.data?.risks ?? [];

  if (!risks) {
    return (
      <div className="space-y-4">
        <Unavailable title="Risk analysis unavailable">{view.risks.note ?? "The risk agent did not return an analysis."}</Unavailable>
        {newsRisks.length > 0 && (
          <Panel title="Risks mentioned in recent news">
            <BulletList items={newsRisks} tone="negative" />
          </Panel>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Panel
        title={
          <span className="inline-flex items-center gap-1.5">
            Overall risk
            <InfoTip label="risk score">
              Score from 0 (lowest) to 100 (highest) assigned by the RiskAgent from the news and financial analysis. It
              is a qualitative LLM assessment, not a statistical measure.
            </InfoTip>
          </span>
        }
        action={<Badge tone={riskTone(risks.overall_risk)}>{risks.overall_risk}</Badge>}
      >
        <ScoreBar score={risks.risk_score} />
        <div className="mt-4">
          <Prose>{risks.summary}</Prose>
        </div>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Financial risks">
          <BulletList items={risks.financial_risks} tone="negative" />
        </Panel>
        <Panel title="Market and macro risks">
          <BulletList items={risks.market_risks} tone="negative" />
        </Panel>
        <Panel title="Operational risks">
          <BulletList items={risks.operational_risks} tone="negative" />
        </Panel>
      </div>

      {(newsRisks.length > 0 || risks.opportunities.length > 0) && (
        <div className="grid gap-4 lg:grid-cols-2">
          {newsRisks.length > 0 && (
            <Panel title="Risks from recent news">
              <BulletList items={newsRisks} tone="warning" />
            </Panel>
          )}
          {risks.opportunities.length > 0 && (
            <Panel title="Offsetting opportunities">
              <BulletList items={risks.opportunities} tone="positive" />
            </Panel>
          )}
        </div>
      )}
    </div>
  );
}
