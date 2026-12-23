// Compact renderers for follow-up workflows (news / finance / comparison)
// so not every answer becomes a full dashboard.

import { Trophy } from "lucide-react";

import { Badge, BulletList, Panel, Prose, Unavailable } from "@/components/analysis/primitives";
import { ArticleList } from "@/components/analysis/tabs/NewsTab";
import { CompanyAnalysisView } from "@/lib/analysis-adapter";
import { ComparisonOutput } from "@/types/analysis";

function CompanyLabel({ view }: { view: CompanyAnalysisView }) {
  return (
    <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-foreground">
      {view.name}
      {view.ticker && <Badge tone="primary" className="font-mono">{view.ticker}</Badge>}
    </p>
  );
}

export function NewsAnswer({ view, showLabel }: { view: CompanyAnalysisView; showLabel: boolean }) {
  const news = view.news.data;
  return (
    <div className="space-y-3">
      {showLabel && <CompanyLabel view={view} />}
      {news ? (
        <>
          <Prose>{news.news_summary}</Prose>
          <div className="grid gap-3 md:grid-cols-2">
            <Panel title="Key events">
              <BulletList items={news.key_events} />
            </Panel>
            <Panel title="Investor impact">
              <Prose>{news.investor_impact}</Prose>
            </Panel>
            {news.opportunities.length > 0 && (
              <Panel title="Opportunities">
                <BulletList items={news.opportunities} tone="positive" />
              </Panel>
            )}
            {news.risks.length > 0 && (
              <Panel title="Risks">
                <BulletList items={news.risks} tone="negative" />
              </Panel>
            )}
          </div>
          {view.sources.length > 0 && (
            <details className="rounded-lg border border-border bg-card px-4 py-3">
              <summary className="cursor-pointer text-sm font-medium text-foreground">
                Sources ({view.sources.length})
              </summary>
              <div className="mt-3">
                <ArticleList sources={view.sources} />
              </div>
            </details>
          )}
        </>
      ) : (
        <Unavailable title="News unavailable">{view.news.note ?? "No news analysis returned."}</Unavailable>
      )}
    </div>
  );
}

export function FinanceAnswer({ view, showLabel }: { view: CompanyAnalysisView; showLabel: boolean }) {
  const finance = view.finance.data;
  return (
    <div className="space-y-3">
      {showLabel && <CompanyLabel view={view} />}
      {finance ? (
        <>
          <Prose>{finance.summary}</Prose>
          <div className="grid gap-3 md:grid-cols-2">
            <Panel title="Valuation">
              <Prose>{finance.valuation}</Prose>
            </Panel>
            <Panel title="Profitability">
              <Prose>{finance.profitability}</Prose>
            </Panel>
            <Panel title="Financial health">
              <Prose>{finance.financial_health}</Prose>
            </Panel>
            <Panel title="Growth potential">
              <Prose>{finance.growth_potential}</Prose>
            </Panel>
            <Panel title="Strengths">
              <BulletList items={finance.strengths} tone="positive" />
            </Panel>
            <Panel title="Weaknesses">
              <BulletList items={finance.weaknesses} tone="negative" />
            </Panel>
          </div>
        </>
      ) : (
        <Unavailable title="Financial analysis unavailable">{view.finance.note ?? "No financial analysis returned."}</Unavailable>
      )}
    </div>
  );
}

export function ComparisonAnswer({ comparison, names }: { comparison: ComparisonOutput; names: Record<string, string> }) {
  const entries = Object.keys({ ...comparison.strengths, ...comparison.weaknesses });
  return (
    <div className="space-y-3">
      <Panel
        title="Comparison"
        action={comparison.confidence ? <Badge>Confidence: {comparison.confidence}</Badge> : undefined}
      >
        <Prose>{comparison.executive_summary}</Prose>
        {comparison.winner && (
          <p className="mt-3 inline-flex items-center gap-2 rounded-md border border-primary/30 bg-primary/10 px-2.5 py-1.5 text-sm text-foreground">
            <Trophy className="h-4 w-4 text-primary" />
            Agent pick: <span className="font-semibold">{names[comparison.winner] ?? comparison.winner}</span>
          </p>
        )}
      </Panel>
      <div className="grid gap-3 md:grid-cols-2">
        <Panel title="Financial comparison">
          <Prose>{comparison.financial_comparison}</Prose>
        </Panel>
        <Panel title="News comparison">
          <Prose>{comparison.news_comparison}</Prose>
        </Panel>
      </div>
      {entries.length > 0 && (
        <div className="grid gap-3 md:grid-cols-2">
          {entries.map((key) => (
            <Panel key={key} title={names[key] ?? key}>
              <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">Strengths</p>
              <BulletList items={comparison.strengths?.[key] ?? []} tone="positive" />
              <p className="mb-1.5 mt-4 text-xs font-medium uppercase tracking-wide text-muted-foreground">Weaknesses</p>
              <BulletList items={comparison.weaknesses?.[key] ?? []} tone="negative" />
            </Panel>
          ))}
        </div>
      )}
      <Panel title="Recommendation" description="Agent view, not financial advice">
        <Prose>{comparison.recommendation}</Prose>
        {comparison.conclusion && (
          <div className="mt-3">
            <Prose>{comparison.conclusion}</Prose>
          </div>
        )}
      </Panel>
    </div>
  );
}
