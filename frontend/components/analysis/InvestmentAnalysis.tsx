"use client";

import { KeyboardEvent, useId, useRef, useState } from "react";

import CompanyHeader from "./CompanyHeader";
import { ExportMenu, SaveReportButton, WatchlistButton } from "./ReportActions";
import KeyMetrics from "./KeyMetrics";
import PriceChart from "./PriceChart";
import FinancialsTab from "./tabs/FinancialsTab";
import MlInsightsTab from "./tabs/MlInsightsTab";
import NewsTab from "./tabs/NewsTab";
import OverviewTab from "./tabs/OverviewTab";
import RiskTab from "./tabs/RiskTab";
import SourcesTab from "./tabs/SourcesTab";
import TechnicalTab from "./tabs/TechnicalTab";
import { useSnapshot } from "@/hooks/useMarketData";
import { CompanyAnalysisView } from "@/lib/analysis-adapter";
import { printElement } from "@/lib/print";
import { buildReportMarkdown, downloadText, reportFilename } from "@/lib/report-markdown";
import { saveReport } from "@/services/library";
import { ChatData, MarketSnapshot } from "@/types/analysis";
import { cn } from "@/lib/utils";

type TabId = "overview" | "financials" | "technical" | "news" | "ml" | "risk" | "sources";

interface TabDef {
  id: TabId;
  label: string;
  available: boolean;
  count?: number;
}

interface Props {
  view: CompanyAnalysisView;
  /** Full /chat result this view came from (used when saving) */
  result: ChatData;
  query: string;
  /** Saved reports render the market snapshot captured at save time */
  savedSnapshot?: MarketSnapshot | null;
  savedAt?: number;
  readOnly?: boolean;
}

/** Keep only this company's slice of the response so the saved report is self-contained. */
function resultForCompany(result: ChatData, key: string): ChatData {
  return {
    workflow: result.workflow,
    companies: result.companies.filter((c) => c.key === key),
    response: key in (result.response ?? {}) ? { [key]: result.response[key] } : {},
    details: result.details?.[key] ? { [key]: result.details[key] } : {},
  };
}

export default function InvestmentAnalysis({ view, result, query, savedSnapshot, savedAt, readOnly = false }: Props) {
  const [tab, setTab] = useState<TabId>("overview");
  const rootRef = useRef<HTMLElement>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const baseId = useId();

  const ticker = view.company?.is_public !== false ? view.ticker : null;
  const live = useSnapshot(savedSnapshot !== undefined ? null : ticker);
  const snapshot =
    savedSnapshot !== undefined ? { data: savedSnapshot, loading: false, error: null } : live;

  async function handleSave(): Promise<string> {
    const meta = await saveReport({
      title: `${view.name} analysis`,
      company_name: view.name,
      ticker: view.ticker,
      query,
      workflow: String(result.workflow),
      payload: { version: 1, result: resultForCompany(result, view.key), snapshot: snapshot.data },
    });
    return meta.id;
  }

  function handleMarkdown() {
    const generatedAt = savedAt ?? Date.now();
    downloadText(
      reportFilename(view.name, view.ticker, generatedAt),
      buildReportMarkdown({ view, snapshot: snapshot.data, query, generatedAt })
    );
  }
  const currency = snapshot.data?.currency ?? view.company?.currency ?? null;

  const tabs: TabDef[] = [
    { id: "overview", label: "Overview", available: view.report.data !== null },
    { id: "financials", label: "Financials", available: view.finance.data !== null || snapshot.data !== null },
    { id: "technical", label: "Technical", available: ticker !== null },
    { id: "news", label: "News", available: view.news.data !== null, count: view.sources.length || undefined },
    { id: "ml", label: "ML Insights", available: ticker !== null },
    { id: "risk", label: "Risk", available: view.risks.data !== null },
    { id: "sources", label: "Sources", available: view.sources.length > 0, count: view.sources.length || undefined },
  ];

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    event.preventDefault();
    setTab(tabs[next].id);
    tabRefs.current[tabs[next].id]?.focus();
  }

  const panels: Record<TabId, React.ReactNode> = {
    overview: <OverviewTab view={view} />,
    financials: <FinancialsTab view={view} snapshot={snapshot.data} snapshotLoading={snapshot.loading} />,
    technical: <TechnicalTab ticker={ticker} currency={currency} />,
    news: <NewsTab view={view} />,
    ml: <MlInsightsTab ticker={ticker} usage={view.recommendation.data?.hybrid ?? null} />,
    risk: <RiskTab view={view} />,
    sources: <SourcesTab view={view} snapshot={snapshot.data} />,
  };

  return (
    <article ref={rootRef} data-print-scope className="space-y-5">
      <CompanyHeader
        name={view.name}
        ticker={view.ticker}
        company={view.company}
        snapshot={snapshot.data}
        loading={snapshot.loading}
        actions={
          <>
            <WatchlistButton ticker={ticker} companyName={view.name} exchange={snapshot.data?.exchange ?? view.company?.exchange ?? null} />
            {!readOnly && <SaveReportButton onSave={handleSave} />}
            <ExportMenu onPrint={() => printElement(rootRef.current)} onMarkdown={handleMarkdown} />
          </>
        }
      />

      {ticker ? (
        <>
          <KeyMetrics snapshot={snapshot.data} loading={snapshot.loading} error={snapshot.error} />
          <div className="print:hidden">
            <PriceChart ticker={ticker} currency={currency} />
          </div>
        </>
      ) : (
        <p className="rounded-lg border border-dashed border-border px-4 py-3 text-sm text-muted-foreground">
          Market data unavailable: no listed ticker was resolved for this company.
        </p>
      )}

      <div>
        <div
          role="tablist"
          aria-label="Analysis sections"
          className="-mx-1 flex gap-1 overflow-x-auto border-b border-border px-1 [scrollbar-width:none] print:hidden"
        >
          {tabs.map((t, index) => {
            const selected = tab === t.id;
            return (
              <button
                key={t.id}
                ref={(el) => {
                  tabRefs.current[t.id] = el;
                }}
                id={`${baseId}-tab-${t.id}`}
                role="tab"
                type="button"
                aria-selected={selected}
                aria-controls={`${baseId}-panel-${t.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => setTab(t.id)}
                onKeyDown={(e) => onTabKeyDown(e, index)}
                className={cn(
                  "relative flex shrink-0 items-center gap-1.5 whitespace-nowrap px-3 pb-2.5 pt-1.5 text-sm font-medium outline-none transition-colors focus-visible:rounded-md focus-visible:ring-2 focus-visible:ring-ring",
                  selected ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                  !t.available && !selected && "text-muted-foreground/60"
                )}
              >
                {t.label}
                {t.count !== undefined && (
                  <span className="rounded bg-secondary px-1 text-[10px] tabular-nums text-muted-foreground">{t.count}</span>
                )}
                {!t.available && <span className="h-1 w-1 rounded-full bg-muted-foreground/50" aria-label="(unavailable)" />}
                {selected && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-primary" aria-hidden />}
              </button>
            );
          })}
        </div>

        {tabs.map((t) => (
          <div
            key={t.id}
            id={`${baseId}-panel-${t.id}`}
            role="tabpanel"
            aria-labelledby={`${baseId}-tab-${t.id}`}
            // A class, not the hidden attribute: Tailwind's base styles force [hidden]
            // to display:none !important, which would keep other tabs out of print.
            aria-hidden={tab !== t.id ? true : undefined}
            className={cn("pt-5", tab !== t.id && "hidden print:block")}
          >
            <h3 className="mb-3 hidden text-base font-semibold print:block">{t.label}</h3>
            {panels[t.id]}
          </div>
        ))}
      </div>
    </article>
  );
}
