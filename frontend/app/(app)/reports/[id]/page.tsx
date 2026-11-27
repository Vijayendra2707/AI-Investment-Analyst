"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";

import InvestmentAnalysis from "@/components/analysis/InvestmentAnalysis";
import { Skeleton, Unavailable } from "@/components/analysis/primitives";
import { toInvestmentViews } from "@/lib/analysis-adapter";
import { formatDate } from "@/lib/format";
import { getErrorMessage } from "@/services/auth";
import { getReport } from "@/services/library";
import { SavedReport } from "@/types/library";

export default function SavedReportPage() {
  const { id } = useParams<{ id: string }>();
  const [state, setState] = useState<{ id: string; report: SavedReport | null; error: string | null } | null>(null);

  useEffect(() => {
    let cancelled = false;
    getReport(id)
      .then((report) => !cancelled && setState({ id, report, error: null }))
      .catch((err) => !cancelled && setState({ id, report: null, error: getErrorMessage(err) }));
    return () => {
      cancelled = true;
    };
  }, [id]);

  const loading = state?.id !== id;
  const report = loading ? null : state?.report ?? null;
  const views = report ? toInvestmentViews(report.payload.result) : [];

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
      <Link
        href="/reports"
        className="mb-4 inline-flex items-center gap-1.5 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:underline print:hidden"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Saved reports
      </Link>

      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-14 w-2/3" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
      ) : !report ? (
        <Unavailable title="Report unavailable">{state?.error ?? "This report could not be loaded."}</Unavailable>
      ) : (
        <>
          <div className="mb-6 rounded-lg border border-border bg-card px-4 py-3">
            <h1 className="text-base font-semibold text-foreground">{report.title}</h1>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Saved {formatDate(report.created_at)} · query “{report.query}” · metrics are as of the save date; the price
              chart shows current data.
            </p>
          </div>
          {views.length === 0 ? (
            <Unavailable title="No analysis content">This saved report doesn&apos;t contain a company analysis.</Unavailable>
          ) : (
            <div className="space-y-10">
              {views.map((view) => (
                <InvestmentAnalysis
                  key={view.key}
                  view={view}
                  result={report.payload.result}
                  query={report.query}
                  savedSnapshot={report.payload.snapshot ?? null}
                  savedAt={report.created_at}
                  readOnly
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
