"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Bookmark, BookmarkCheck, ChevronDown, Download, FileDown, Loader2, Printer, Star } from "lucide-react";

import { useWatchlist } from "@/components/providers/WatchlistProvider";
import { getErrorMessage } from "@/services/auth";
import { cn } from "@/lib/utils";

const buttonClass =
  "flex h-8 items-center gap-1.5 rounded-lg border border-border px-2.5 text-xs font-medium text-foreground outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50";

export function WatchlistButton({
  ticker,
  companyName,
  exchange,
}: {
  ticker: string | null;
  companyName: string;
  exchange: string | null;
}) {
  const { has, add, remove, tickers } = useWatchlist();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!ticker) return null;
  const watching = has(ticker);

  async function toggle() {
    setBusy(true);
    setError(null);
    try {
      if (watching) await remove(ticker!);
      else await add({ ticker: ticker!, company_name: companyName, exchange });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy || tickers === null}
      aria-pressed={watching}
      title={error ?? undefined}
      className={cn(buttonClass, watching && "border-primary/40 text-primary", error && "border-negative/40")}
    >
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Star className={cn("h-3.5 w-3.5", watching && "fill-current")} />}
      <span className="hidden sm:inline">{watching ? "Watching" : "Watchlist"}</span>
    </button>
  );
}

export function SaveReportButton({ onSave }: { onSave: () => Promise<string> }) {
  const [state, setState] = useState<{ status: "idle" | "saving" | "saved" | "error"; id?: string; error?: string }>({
    status: "idle",
  });

  async function save() {
    setState({ status: "saving" });
    try {
      const id = await onSave();
      setState({ status: "saved", id });
    } catch (err) {
      setState({ status: "error", error: getErrorMessage(err) });
    }
  }

  if (state.status === "saved" && state.id) {
    return (
      <Link href={`/reports/${state.id}`} className={cn(buttonClass, "border-primary/40 text-primary")}>
        <BookmarkCheck className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Saved · view</span>
      </Link>
    );
  }

  return (
    <button
      type="button"
      onClick={save}
      disabled={state.status === "saving"}
      title={state.status === "error" ? state.error : undefined}
      className={cn(buttonClass, state.status === "error" && "border-negative/40 text-negative")}
    >
      {state.status === "saving" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Bookmark className="h-3.5 w-3.5" />}
      <span className="hidden sm:inline">{state.status === "error" ? "Retry save" : "Save report"}</span>
    </button>
  );
}

export function ExportMenu({ onPrint, onMarkdown }: { onPrint: () => void; onMarkdown: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDocument(event: MouseEvent | KeyboardEvent) {
      if (event instanceof KeyboardEvent) {
        if (event.key === "Escape") setOpen(false);
        return;
      }
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDocument);
    document.addEventListener("keydown", onDocument);
    return () => {
      document.removeEventListener("mousedown", onDocument);
      document.removeEventListener("keydown", onDocument);
    };
  }, [open]);

  const item =
    "flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-popover-foreground outline-none hover:bg-accent focus-visible:bg-accent";

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open} className={buttonClass}>
        <Download className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Export</span>
        <ChevronDown className="h-3 w-3 text-muted-foreground" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-30 mt-1 w-48 rounded-lg border border-border bg-popover p-1 shadow-lg">
          <button
            role="menuitem"
            type="button"
            className={item}
            onClick={() => {
              setOpen(false);
              onPrint();
            }}
          >
            <Printer className="h-3.5 w-3.5" />
            Print or save as PDF
          </button>
          <button
            role="menuitem"
            type="button"
            className={item}
            onClick={() => {
              setOpen(false);
              onMarkdown();
            }}
          >
            <FileDown className="h-3.5 w-3.5" />
            Download Markdown
          </button>
        </div>
      )}
    </div>
  );
}
