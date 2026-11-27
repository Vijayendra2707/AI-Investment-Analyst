"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Check, FileDown, Loader2, Pencil, Search, Trash2, X } from "lucide-react";

import { Badge, Skeleton } from "@/components/analysis/primitives";
import { PageContainer, PageHeader } from "@/components/common/Page";
import { toInvestmentViews } from "@/lib/analysis-adapter";
import { formatDate } from "@/lib/format";
import { buildReportMarkdown, downloadText, reportFilename } from "@/lib/report-markdown";
import { getErrorMessage } from "@/services/auth";
import { deleteReport, getReport, listReports, renameReport } from "@/services/library";
import { ReportMeta } from "@/types/library";

const iconButton =
  "rounded-md p-1.5 text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

async function downloadReport(meta: ReportMeta) {
  const report = await getReport(meta.id);
  const view = toInvestmentViews(report.payload.result)[0];
  if (!view) throw new Error("Report has no analysis content");
  downloadText(
    reportFilename(meta.company_name, meta.ticker, meta.created_at),
    buildReportMarkdown({
      view,
      snapshot: report.payload.snapshot,
      query: meta.query,
      generatedAt: meta.created_at,
      title: meta.title,
    })
  );
}

function ReportRow({
  report,
  onRenamed,
  onDeleted,
}: {
  report: ReportMeta;
  onRenamed: (title: string) => void;
  onDeleted: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(report.title);
  const [busy, setBusy] = useState<null | "rename" | "delete" | "download">(null);
  const [error, setError] = useState<string | null>(null);

  async function run(kind: "rename" | "delete" | "download", action: () => Promise<void>) {
    setBusy(kind);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error && !("isAxiosError" in err) ? err.message : getErrorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <li className="px-4 py-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
        <div className="min-w-0 flex-1">
          {editing ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const clean = title.trim();
                if (!clean) return;
                void run("rename", async () => {
                  await renameReport(report.id, clean);
                  onRenamed(clean);
                  setEditing(false);
                });
              }}
              className="flex items-center gap-1.5"
            >
              <input
                autoFocus
                value={title}
                maxLength={120}
                onChange={(e) => setTitle(e.target.value)}
                aria-label="Report title"
                className="h-8 flex-1 rounded-md border border-input bg-transparent px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <button type="submit" className={iconButton} aria-label="Save title" disabled={busy !== null}>
                {busy === "rename" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              </button>
              <button
                type="button"
                className={iconButton}
                aria-label="Cancel rename"
                onClick={() => {
                  setTitle(report.title);
                  setEditing(false);
                }}
              >
                <X className="h-4 w-4" />
              </button>
            </form>
          ) : (
            <Link href={`/reports/${report.id}`} className="block truncate text-sm font-medium text-foreground outline-none hover:text-primary focus-visible:underline">
              {report.title}
            </Link>
          )}
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            {report.ticker && <Badge tone="primary" className="font-mono">{report.ticker}</Badge>}
            <span>{report.company_name}</span>
            <span>· {formatDate(report.created_at)}</span>
            <span className="hidden truncate sm:inline">· “{report.query}”</span>
          </div>
        </div>
        {!editing && (
          <div className="flex gap-1 self-end sm:self-auto">
            <button
              type="button"
              className={iconButton}
              aria-label={`Download ${report.title} as Markdown`}
              disabled={busy !== null}
              onClick={() => run("download", () => downloadReport(report))}
            >
              {busy === "download" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}
            </button>
            <button type="button" className={iconButton} aria-label={`Rename ${report.title}`} onClick={() => setEditing(true)}>
              <Pencil className="h-4 w-4" />
            </button>
            <button
              type="button"
              className={`${iconButton} hover:bg-negative/10 hover:text-negative`}
              aria-label={`Delete ${report.title}`}
              disabled={busy !== null}
              onClick={() => {
                if (!window.confirm(`Delete "${report.title}"? This permanently removes the saved report.`)) return;
                void run("delete", async () => {
                  await deleteReport(report.id);
                  onDeleted();
                });
              }}
            >
              {busy === "delete" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
            </button>
          </div>
        )}
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-negative">{error}</p>}
    </li>
  );
}

export default function ReportsPage() {
  const [reports, setReports] = useState<ReportMeta[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [company, setCompany] = useState("all");

  useEffect(() => {
    listReports()
      .then(setReports)
      .catch((err) => setError(getErrorMessage(err)));
  }, []);

  const companies = useMemo(() => {
    const map = new Map<string, string>();
    reports?.forEach((r) => map.set(r.ticker ?? r.company_name, r.ticker ? `${r.company_name} (${r.ticker})` : r.company_name));
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [reports]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return (reports ?? []).filter((r) => {
      if (company !== "all" && (r.ticker ?? r.company_name) !== company) return false;
      if (!term) return true;
      return `${r.title} ${r.company_name} ${r.ticker ?? ""} ${r.query}`.toLowerCase().includes(term);
    });
  }, [reports, query, company]);

  return (
    <PageContainer>
      <PageHeader title="Saved Reports" description="Analyses you saved. Stored on the server with your account." />

      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <label className="relative block flex-1">
          <span className="sr-only">Search reports</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by title, company, ticker or query"
            className="h-10 w-full rounded-lg border border-input bg-card pl-9 pr-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-primary/60 focus-visible:ring-2 focus-visible:ring-primary/20"
          />
        </label>
        <label className="block sm:w-56">
          <span className="sr-only">Filter by company</span>
          <select
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            className="h-10 w-full rounded-lg border border-input bg-card px-3 text-sm text-foreground outline-none focus-visible:border-primary/60 focus-visible:ring-2 focus-visible:ring-primary/20"
          >
            <option value="all">All companies</option>
            {companies.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error ? (
        <p role="alert" className="rounded-xl border border-negative/30 bg-negative/5 px-4 py-3 text-sm text-negative">
          Couldn&apos;t load reports: {error}
        </p>
      ) : reports === null ? (
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full rounded-xl" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border px-6 py-10 text-center text-sm text-muted-foreground">
          {reports.length === 0 ? (
            <>
              No saved reports yet. Run an{" "}
              <Link href="/chat" className="text-primary hover:underline">
                analysis
              </Link>{" "}
              and choose Save report.
            </>
          ) : (
            "No reports match your filters."
          )}
        </div>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {filtered.map((r) => (
            <ReportRow
              key={r.id}
              report={r}
              onRenamed={(title) => setReports((prev) => prev?.map((x) => (x.id === r.id ? { ...x, title } : x)) ?? null)}
              onDeleted={() => setReports((prev) => prev?.filter((x) => x.id !== r.id) ?? null)}
            />
          ))}
        </ul>
      )}
    </PageContainer>
  );
}
