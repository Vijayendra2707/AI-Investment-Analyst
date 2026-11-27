"use client";

import { KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { Loader2, Search } from "lucide-react";

import { cn } from "@/lib/utils";
import { getErrorMessage } from "@/services/auth";
import { CompanyMatch, searchCompanies } from "@/services/market";

interface Props {
  onSelect: (company: CompanyMatch) => void | Promise<void>;
  placeholder?: string;
  disabled?: boolean;
  /** Tickers to mark as already added */
  isAdded?: (ticker: string) => boolean;
}

interface SearchState {
  query: string;
  results: CompanyMatch[];
  error: string | null;
}

const MIN_CHARS = 2;
const DEBOUNCE_MS = 350;

/** Accessible combobox: type a company name or ticker, pick a listing. */
export default function CompanySearch({ onSelect, placeholder = "Search company name or ticker", disabled, isAdded }: Props) {
  const [value, setValue] = useState("");
  const [debounced, setDebounced] = useState("");
  const [state, setState] = useState<SearchState>({ query: "", results: [], error: null });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);

  const query = value.trim();

  // Debounce typing.
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(query), DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [query]);

  // Fetch results for the debounced query.
  useEffect(() => {
    if (debounced.length < MIN_CHARS) return;
    let cancelled = false;
    searchCompanies(debounced)
      .then((results) => !cancelled && setState({ query: debounced, results, error: null }))
      .catch((err) => !cancelled && setState({ query: debounced, results: [], error: getErrorMessage(err) }));
    return () => {
      cancelled = true;
    };
  }, [debounced]);

  // Close when clicking outside.
  useEffect(() => {
    if (!open) return;
    function onDown(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const ready = query.length >= MIN_CHARS && state.query === query;
  const loading = query.length >= MIN_CHARS && !ready;
  const results = ready ? state.results : [];
  const showList = open && query.length >= MIN_CHARS;

  async function choose(company: CompanyMatch) {
    setOpen(false);
    setValue("");
    await onSelect(company);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActive((i) => (results.length ? (i + 1) % results.length : 0));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((i) => (results.length ? (i - 1 + results.length) % results.length : 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const pick = results[active];
      if (showList && pick) void choose(pick);
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <input
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && results[active] ? `${listId}-${active}` : undefined}
        aria-label="Search company"
        value={value}
        disabled={disabled}
        onChange={(e) => {
          setValue(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        maxLength={80}
        autoComplete="off"
        className="h-10 w-full rounded-lg border border-input bg-card pl-9 pr-9 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-primary/60 focus-visible:ring-2 focus-visible:ring-primary/20 disabled:opacity-50"
      />
      {loading && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />}

      {showList && (
        <div className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-lg border border-border bg-popover shadow-lg">
          {loading ? (
            <p className="px-3 py-3 text-sm text-muted-foreground">Searching…</p>
          ) : state.error ? (
            <p className="px-3 py-3 text-sm text-negative">{state.error}</p>
          ) : results.length === 0 ? (
            <p className="px-3 py-3 text-sm text-muted-foreground">No listed companies match “{query}”.</p>
          ) : (
            <ul id={listId} role="listbox" aria-label="Matching companies" className="max-h-80 overflow-y-auto py-1">
              {results.map((company, index) => {
                const added = isAdded?.(company.ticker) ?? false;
                return (
                  <li
                    key={company.ticker}
                    id={`${listId}-${index}`}
                    role="option"
                    aria-selected={index === active}
                    onMouseEnter={() => setActive(index)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      void choose(company);
                    }}
                    className={cn(
                      "flex cursor-pointer items-center gap-3 px-3 py-2 text-sm",
                      index === active ? "bg-accent" : ""
                    )}
                  >
                    <span className="w-28 shrink-0 truncate font-mono text-xs font-semibold text-foreground">{company.ticker}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-popover-foreground">{company.company_name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {company.exchange_full_name || company.exchange}
                        {company.currency ? ` · ${company.currency}` : ""}
                        {company.listings > 1 ? ` · ${company.listings - 1} other listing${company.listings > 2 ? "s" : ""}` : ""}
                      </span>
                    </span>
                    {added && <span className="shrink-0 text-[11px] text-primary">Added</span>}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
