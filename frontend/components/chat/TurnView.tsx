"use client";

import { AlertTriangle, RotateCw } from "lucide-react";
import { memo, useMemo } from "react";

import AnalysisProgress from "./AnalysisProgress";
import { FinanceAnswer, NewsAnswer } from "./AnswerViews";
import ComparisonDashboard from "@/components/comparison/ComparisonDashboard";
import PortfolioAnswer, { isPortfolioResponse } from "./PortfolioAnswer";
import InvestmentAnalysis from "@/components/analysis/InvestmentAnalysis";
import { Unavailable } from "@/components/analysis/primitives";
import { toComparison, toDetailViews, toInvestmentViews } from "@/lib/analysis-adapter";
import { ChatData } from "@/types/analysis";
import { Turn } from "@/types/conversation";

export function ResultView({ result, query }: { result: ChatData; query: string }) {
  const content = useMemo(() => {
    switch (result.workflow) {
      case "investment": {
        const views = toInvestmentViews(result);
        if (views.length === 0) return null;
        return (
          <div className="space-y-10">
            {views.map((view) => (
              <InvestmentAnalysis key={view.key} view={view} result={result} query={query} />
            ))}
          </div>
        );
      }
      case "portfolio": {
        return isPortfolioResponse(result.response) ? <PortfolioAnswer data={result.response} /> : null;
      }
      case "comparison": {
        if (!toComparison(result) && result.companies.length === 0) return null;
        return <ComparisonDashboard result={result} />;
      }
      case "news":
      case "finance":
      case "news_finance": {
        const views = toDetailViews(result);
        if (views.length === 0) return null;
        const multi = views.length > 1;
        return (
          <div className="space-y-6">
            {views.map((view) => (
              <div key={view.key} className="space-y-5">
                {result.workflow !== "finance" && <NewsAnswer view={view} showLabel={multi || result.workflow === "news_finance"} />}
                {result.workflow !== "news" && <FinanceAnswer view={view} showLabel={multi && result.workflow === "finance"} />}
              </div>
            ))}
          </div>
        );
      }
      default:
        return null;
    }
  }, [result, query]);

  if (content) return content;

  return (
    <Unavailable title="No structured result">
      The agents returned an empty response for this query
      {result.companies.length === 0 ? " and no company could be resolved. Try naming a listed company." : "."}
    </Unavailable>
  );
}

function TurnView({ turn, onRetry }: { turn: Turn; onRetry: () => void }) {
  return (
    <div className="space-y-4">
      {/* User query */}
      <div className="flex justify-end print:hidden">
        <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-secondary px-4 py-2.5 text-sm text-secondary-foreground">
          {turn.query}
        </p>
      </div>

      {/* Assistant */}
      {turn.status === "pending" && <AnalysisProgress startedAt={turn.startedAt} />}

      {turn.status === "error" && (
        <div role="alert" className="flex flex-col gap-3 rounded-xl border border-negative/30 bg-negative/5 px-4 py-3 sm:flex-row sm:items-center">
          <AlertTriangle className="h-4 w-4 shrink-0 text-negative" />
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-medium text-foreground">The analysis didn&apos;t complete</p>
            <p className="text-muted-foreground">{turn.error ?? "Unknown error."}</p>
          </div>
          <button
            type="button"
            onClick={onRetry}
            className="flex h-8 items-center gap-1.5 self-start rounded-lg border border-border px-3 text-xs font-medium text-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring sm:self-auto"
          >
            <RotateCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      )}

      {turn.status === "success" && turn.result && <ResultView result={turn.result} query={turn.query} />}
    </div>
  );
}

export default memo(TurnView);
