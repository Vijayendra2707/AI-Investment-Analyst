"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Check, Pencil, Search, Trash2, X } from "lucide-react";

import { Badge } from "@/components/analysis/primitives";
import { PageContainer, PageHeader } from "@/components/common/Page";
import { useConversations } from "@/components/providers/ConversationProvider";
import { formatRelativeTime } from "@/lib/format";
import { Conversation } from "@/types/conversation";

const WORKFLOW_LABEL: Record<string, string> = {
  investment: "Analysis",
  comparison: "Comparison",
  news: "News",
  finance: "Financials",
  news_finance: "News + Financials",
};

function summary(conversation: Conversation) {
  const last = [...conversation.turns].reverse().find((t) => t.status === "success");
  const workflow = last?.result?.workflow;
  const companies = last?.result?.companies.map((c) => c.ticker ?? c.company_name) ?? [];
  return { workflow: workflow ? WORKFLOW_LABEL[workflow] ?? workflow : null, companies };
}

function Row({ conversation }: { conversation: Conversation }) {
  const { rename, remove } = useConversations();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(conversation.title);
  const info = summary(conversation);
  const pending = conversation.turns.some((t) => t.status === "pending");

  function confirmDelete() {
    if (window.confirm(`Delete "${conversation.title}"? This removes it from this browser and clears its server-side context.`)) {
      remove(conversation.id);
    }
  }

  return (
    <li className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
      <div className="min-w-0 flex-1">
        {editing ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              rename(conversation.id, title);
              setEditing(false);
            }}
            className="flex items-center gap-1.5"
          >
            <input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-label="Conversation title"
              className="h-8 flex-1 rounded-md border border-input bg-transparent px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <button type="submit" className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground" aria-label="Save title">
              <Check className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setTitle(conversation.title);
                setEditing(false);
              }}
              className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
              aria-label="Cancel rename"
            >
              <X className="h-4 w-4" />
            </button>
          </form>
        ) : (
          <Link href={`/chat/${conversation.id}`} className="block truncate text-sm font-medium text-foreground outline-none hover:text-primary focus-visible:underline">
            {conversation.title}
          </Link>
        )}
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          {pending ? <Badge tone="primary">Running</Badge> : info.workflow && <Badge>{info.workflow}</Badge>}
          {info.companies.map((c) => (
            <span key={c} className="font-mono">{c}</span>
          ))}
          <span>· {conversation.turns.length} {conversation.turns.length === 1 ? "query" : "queries"}</span>
          <span>· {formatRelativeTime(conversation.updatedAt)}</span>
        </div>
      </div>
      {!editing && (
        <div className="flex gap-1 self-end sm:self-auto">
          <button onClick={() => setEditing(true)} className="rounded-md p-1.5 text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring" aria-label={`Rename ${conversation.title}`}>
            <Pencil className="h-4 w-4" />
          </button>
          <button onClick={confirmDelete} className="rounded-md p-1.5 text-muted-foreground outline-none hover:bg-negative/10 hover:text-negative focus-visible:ring-2 focus-visible:ring-ring" aria-label={`Delete ${conversation.title}`}>
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      )}
    </li>
  );
}

export default function HistoryPage() {
  const { conversations } = useConversations();
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    const sorted = [...conversations].sort((a, b) => b.updatedAt - a.updatedAt);
    if (!term) return sorted;
    return sorted.filter(
      (c) =>
        c.title.toLowerCase().includes(term) ||
        c.turns.some((t) => t.query.toLowerCase().includes(term) || t.result?.companies.some((co) => `${co.company_name} ${co.ticker ?? ""}`.toLowerCase().includes(term)))
    );
  }, [conversations, query]);

  return (
    <PageContainer>
      <PageHeader title="Analysis History" description="Conversations are kept in this browser. The server keeps conversation context only while it is running." />

      <label className="relative mb-4 block">
        <span className="sr-only">Search conversations</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by title, query, company or ticker"
          className="h-10 w-full rounded-lg border border-input bg-card pl-9 pr-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-primary/60 focus-visible:ring-2 focus-visible:ring-primary/20"
        />
      </label>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border px-6 py-10 text-center text-sm text-muted-foreground">
          {conversations.length === 0 ? (
            <>
              No analyses yet.{" "}
              <Link href="/chat" className="text-primary hover:underline">
                Start one
              </Link>
              .
            </>
          ) : (
            "No conversations match your search."
          )}
        </div>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {filtered.map((c) => (
            <Row key={c.id} conversation={c} />
          ))}
        </ul>
      )}
    </PageContainer>
  );
}
