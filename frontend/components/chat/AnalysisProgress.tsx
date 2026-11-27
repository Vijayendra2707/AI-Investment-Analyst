"use client";

import { useEffect, useState } from "react";
import { Check, CircleSlash, Loader2, Square, X } from "lucide-react";

import { cn } from "@/lib/utils";
import { Stage, Turn } from "@/types/conversation";

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [active]);
  return now;
}

function seconds(from: number, to: number) {
  return Math.max(0, Math.round((to - from) / 1000));
}

function StageRow({ stage, now }: { stage: Stage; now: number }) {
  const end = stage.finished_at ?? now;
  return (
    <li className="flex items-center gap-2.5 text-xs">
      <span className="flex h-4 w-4 shrink-0 items-center justify-center">
        {stage.status === "running" && <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />}
        {stage.status === "done" && <Check className="h-3.5 w-3.5 text-positive" />}
        {stage.status === "failed" && <X className="h-3.5 w-3.5 text-negative" />}
        {stage.status === "cancelled" && <CircleSlash className="h-3.5 w-3.5 text-muted-foreground" />}
      </span>
      <span className={cn("flex-1", stage.status === "running" ? "font-medium text-foreground" : "text-muted-foreground")}>
        {stage.label}
      </span>
      <span className="font-mono tabular-nums text-muted-foreground">{seconds(stage.started_at, end)}s</span>
    </li>
  );
}

/** Live per-agent progress reported by the backend job (LangGraph task events). */
export default function AnalysisProgress({ turn, onCancel }: { turn: Turn; onCancel: () => void }) {
  const now = useNow(true);
  const start = turn.started_at ?? turn.created_at;
  const running = turn.stages.filter((s) => s.status === "running");
  const headline =
    turn.status === "queued"
      ? "Waiting for a free worker…"
      : running.length
        ? running.map((s) => s.label).join(" · ")
        : "Starting agents…";

  return (
    <div className="rounded-xl border border-border bg-card" role="status" aria-live="polite">
      <div className="flex items-center gap-3 px-4 py-3">
        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-foreground">{headline}</p>
          <p className="text-xs text-muted-foreground">
            {seconds(start, now)}s elapsed · runs on the server, so you can leave this page and come back
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          disabled={turn.cancel_requested}
          className="flex shrink-0 items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
        >
          <Square className="h-3 w-3" />
          Stop
        </button>
      </div>
      {turn.stages.length > 0 && (
        <ol className="space-y-1.5 border-t border-border px-4 py-3">
          {turn.stages.map((stage, index) => (
            <StageRow key={`${stage.key}-${index}`} stage={stage} now={now} />
          ))}
        </ol>
      )}
    </div>
  );
}

/** Compact record of a finished run's stages. */
export function StageSummary({ turn }: { turn: Turn }) {
  const finished = turn.finished_at;
  if (turn.stages.length === 0 || !turn.started_at || !finished) return null;
  return (
    <details className="text-xs text-muted-foreground print:hidden">
      <summary className="cursor-pointer select-none outline-none hover:text-foreground">
        {turn.stages.length} agent steps · {seconds(turn.started_at, finished)}s
      </summary>
      <ol className="mt-2 space-y-1.5 rounded-lg border border-border bg-card px-3 py-2">
        {turn.stages.map((stage, index) => (
          <StageRow key={`${stage.key}-${index}`} stage={stage} now={finished} />
        ))}
      </ol>
    </details>
  );
}
