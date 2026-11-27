"use client";

import { useEffect, useState } from "react";
import { ChevronDown, Loader2 } from "lucide-react";

import { cn } from "@/lib/utils";

// The actual LangGraph pipeline (graphs/master_graph.py + graphs/workflows/*).
// The API does not stream node events, so stages are listed for context only
// and are never marked as completed.
const PIPELINE: { label: string; detail: string }[] = [
  { label: "Intent", detail: "Classifies the request (analysis, comparison, news, finance)" },
  { label: "Planner", detail: "Selects the workflow and the companies involved" },
  { label: "Resolver", detail: "Resolves company names to tickers and exchanges" },
  { label: "News + Finance", detail: "Run in parallel: web news search and financial data" },
  { label: "Risk", detail: "Investment analysis only: financial, market and operational risks" },
  { label: "Recommendation", detail: "Investment analysis only: agent view and confidence" },
  { label: "Report", detail: "Investment analysis only: final structured report" },
];

function useElapsed(startedAt: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return Math.max(0, Math.floor((now - startedAt) / 1000));
}

export default function AnalysisProgress({ startedAt }: { startedAt: number }) {
  const elapsed = useElapsed(startedAt);
  const [open, setOpen] = useState(false);

  return (
    <div className="rounded-xl border border-border bg-card" role="status" aria-live="polite">
      <div className="flex items-center gap-3 px-4 py-3">
        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-foreground">Agents are working on your request</p>
          <p className="text-xs text-muted-foreground">
            Full company analyses usually take 30–90 seconds · {elapsed}s elapsed
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          Pipeline
          <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
        </button>
      </div>

      {/* Indeterminate bar: honest about not knowing the current stage */}
      <div className="relative h-0.5 overflow-hidden bg-muted">
        <div className="absolute inset-y-0 w-1/3 animate-[af-indeterminate_1.6s_ease-in-out_infinite] bg-primary/70" />
      </div>

      {open && (
        <div className="px-4 py-3">
          <ol className="space-y-2">
            {PIPELINE.map((stage, index) => (
              <li key={stage.label} className="flex gap-3 text-xs">
                <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-border text-[10px] text-muted-foreground">
                  {index + 1}
                </span>
                <span>
                  <span className="font-medium text-foreground">{stage.label}</span>
                  <span className="text-muted-foreground"> · {stage.detail}</span>
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-[11px] text-muted-foreground">
            Live per-agent status isn&apos;t available: the API returns results when the whole pipeline finishes.
          </p>
        </div>
      )}
    </div>
  );
}
