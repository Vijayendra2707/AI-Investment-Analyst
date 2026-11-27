"use client";

import { ReactNode, useState } from "react";

import { Badge, Skeleton } from "./primitives";
import { formatDate, formatPrice, formatSigned, formatSignedPercent, trendClass } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Company, MarketSnapshot } from "@/types/analysis";

interface Props {
  name: string;
  ticker: string | null;
  company: Company | null;
  snapshot: MarketSnapshot | null;
  loading: boolean;
  actions?: ReactNode;
}

function CompanyLogo({ src, name }: { src: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-border bg-secondary text-sm font-semibold text-secondary-foreground">
        {name.slice(0, 2).toUpperCase()}
      </span>
    );
  }
  return (
    <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-white p-1.5">
      {/* External logo from the market data provider */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" className="h-full w-full object-contain" onError={() => setFailed(true)} referrerPolicy="no-referrer" />
    </span>
  );
}

export default function CompanyHeader({ name, ticker, company, snapshot, loading, actions }: Props) {
  const exchange = snapshot?.exchange ?? company?.exchange ?? null;
  const sector = snapshot?.sector ?? company?.sector ?? null;
  const industry = snapshot?.industry ?? company?.industry ?? null;
  const displayName = snapshot?.company_name ?? name;

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 gap-3.5">
        <CompanyLogo src={snapshot?.image ?? null} name={displayName} />
        <div className="min-w-0">
          <h2 className="truncate text-xl font-semibold tracking-tight text-foreground">{displayName}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            {ticker && <Badge tone="primary" className="font-mono">{ticker}</Badge>}
            {exchange && <span>{exchange}</span>}
            {sector && <span aria-hidden>·</span>}
            {sector && <span>{sector}</span>}
            {industry && <span aria-hidden>·</span>}
            {industry && <span>{industry}</span>}
            {company && !company.is_public && <Badge tone="warning">Private company</Badge>}
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:items-end">
        {loading ? (
          <div className="space-y-1.5 sm:items-end">
            <Skeleton className="h-7 w-28" />
            <Skeleton className="h-4 w-24" />
          </div>
        ) : snapshot?.price != null ? (
          <div className="sm:text-right">
            <p className="font-mono text-2xl font-semibold tabular-nums tracking-tight text-foreground">
              {formatPrice(snapshot.price, snapshot.currency)}
            </p>
            <p className={cn("font-mono text-sm tabular-nums", trendClass(snapshot.change))}>
              {formatSigned(snapshot.change)} ({formatSignedPercent(snapshot.change_percentage)})
              <span className="ml-2 font-sans text-xs text-muted-foreground">as of {formatDate(snapshot.as_of)}</span>
            </p>
          </div>
        ) : null}

        {actions && <div className="flex gap-1.5 print:hidden">{actions}</div>}
      </div>
    </div>
  );
}
