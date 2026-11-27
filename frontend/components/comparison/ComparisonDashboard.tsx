"use client";

import { useRef } from "react";
import { Printer } from "lucide-react";

import ComparisonMetrics from "./ComparisonMetrics";
import RelativePerformanceChart from "./RelativePerformanceChart";
import { Badge, BulletList, Panel, Prose, Unavailable } from "@/components/analysis/primitives";
import { ComparisonAnswer } from "@/components/chat/AnswerViews";
import { WatchlistButton } from "@/components/analysis/ReportActions";
import { toComparison, toDetailViews } from "@/lib/analysis-adapter";
import { printElement } from "@/lib/print";
import { ChatData } from "@/types/analysis";

export default function ComparisonDashboard({ result }: { result: ChatData }) {
  const rootRef = useRef<HTMLElement>(null);
  const comparison = toComparison(result);
  const views = toDetailViews(result);
  const names = Object.fromEntries(result.companies.map((c) => [c.key, c.company_name]));
  const tickers = result.companies.filter((c) => c.is_public && c.ticker).map((c) => c.ticker as string);
  const tickerNames = Object.fromEntries(result.companies.filter((c) => c.ticker).map((c) => [c.ticker as string, c.company_name]));

  return (
    <article ref={rootRef} data-print-scope className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Comparison</p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-foreground">
            {result.companies.map((c) => c.company_name).join(" vs ")}
          </h2>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {result.companies.map((c) => (
              <Badge key={c.key} tone="primary" className="font-mono">
                {c.ticker ?? c.company_name}
              </Badge>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5 print:hidden">
          {result.companies.map((c) =>
            c.ticker ? <WatchlistButton key={c.key} ticker={c.ticker} companyName={c.company_name} exchange={c.exchange} /> : null
          )}
          <button
            type="button"
            onClick={() => printElement(rootRef.current)}
            className="flex h-8 items-center gap-1.5 rounded-lg border border-border px-2.5 text-xs font-medium text-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Printer className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Print</span>
          </button>
        </div>
      </div>

      {tickers.length >= 1 && (
        <div className="grid gap-5 xl:grid-cols-2">
          <ComparisonMetrics tickers={tickers} names={tickerNames} />
          <div className="print:hidden">
            <RelativePerformanceChart tickers={tickers} />
          </div>
        </div>
      )}

      {comparison ? (
        <ComparisonAnswer comparison={comparison} names={names} />
      ) : (
        <Unavailable title="Comparison summary unavailable">The comparison agent didn&apos;t return a structured result.</Unavailable>
      )}

      {views.some((v) => v.finance.data || v.news.data) && (
        <div className="grid gap-4 lg:grid-cols-2">
          {views.map((view) => (
            <Panel key={view.key} title={view.name} description="Per-company agent analysis">
              {view.finance.data ? (
                <>
                  <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Financials</p>
                  <Prose>{view.finance.data.summary}</Prose>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">Financial analysis unavailable{view.finance.note ? `: ${view.finance.note}` : "."}</p>
              )}
              {view.news.data && (
                <div className="mt-4">
                  <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Recent news</p>
                  <BulletList items={view.news.data.key_events.slice(0, 4)} />
                </div>
              )}
            </Panel>
          ))}
        </div>
      )}
    </article>
  );
}
