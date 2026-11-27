"use client";

import { FormEvent, useState } from "react";
import { Loader2, X } from "lucide-react";

import CompanySearch from "@/components/common/CompanySearch";
import { getErrorMessage } from "@/services/auth";
import { CompanyMatch } from "@/services/market";
import { addHolding } from "@/services/portfolio";

const input =
  "h-10 w-full rounded-lg border border-input bg-card px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-primary/60 focus-visible:ring-2 focus-visible:ring-primary/20";

export default function AddHoldingForm({
  onAdded,
  existing,
}: {
  onAdded: () => void;
  existing: (ticker: string) => boolean;
}) {
  const [company, setCompany] = useState<CompanyMatch | null>(null);
  const [quantity, setQuantity] = useState("");
  const [cost, setCost] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const qty = Number(quantity);
  const avg = Number(cost);
  const valid = company !== null && quantity !== "" && cost !== "" && qty > 0 && avg >= 0;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!valid || !company) return;
    setBusy(true);
    setError(null);
    try {
      await addHolding({
        ticker: company.ticker,
        company_name: company.company_name,
        exchange: company.exchange,
        currency: company.currency,
        quantity: qty,
        average_cost: avg,
      });
      setCompany(null);
      setQuantity("");
      setCost("");
      onAdded();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="rounded-xl border border-border bg-card p-4">
      <p className="mb-3 text-sm font-semibold text-foreground">Add holding</p>
      <div className="grid gap-3 md:grid-cols-[1fr_140px_160px_auto] md:items-end">
        <div>
          <span className="mb-1.5 block text-xs font-medium text-muted-foreground">Company</span>
          {company ? (
            <div className="flex h-10 items-center gap-2 rounded-lg border border-primary/40 bg-primary/5 px-3 text-sm">
              <span className="font-mono text-xs font-semibold">{company.ticker}</span>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">
                {company.company_name} · {company.exchange}
              </span>
              <button type="button" onClick={() => setCompany(null)} aria-label="Change company" className="rounded p-0.5 text-muted-foreground hover:text-foreground">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <CompanySearch onSelect={(c) => setCompany(c)} isAdded={existing} placeholder="Search company or ticker" />
          )}
        </div>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-muted-foreground">Quantity</span>
          <input type="number" inputMode="decimal" min="0" step="any" value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="10" className={input} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-muted-foreground">
            Average cost{company?.currency ? ` (${company.currency})` : ""}
          </span>
          <input type="number" inputMode="decimal" min="0" step="any" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="Per share" className={input} />
        </label>
        <button
          type="submit"
          disabled={!valid || busy || (company !== null && existing(company.ticker))}
          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground outline-none hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          Add
        </button>
      </div>
      {company && existing(company.ticker) && (
        <p className="mt-2 text-xs text-warning">{company.ticker} is already in your portfolio. Edit that position instead.</p>
      )}
      {error && <p role="alert" className="mt-2 text-xs text-negative">{error}</p>}
      <p className="mt-2 text-[11px] text-muted-foreground">Enter the average cost per share in the listing&apos;s trading currency.</p>
    </form>
  );
}
