"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { GitCompareArrows } from "lucide-react";

import { PageContainer, PageHeader } from "@/components/common/Page";
import { useConversations } from "@/components/providers/ConversationProvider";

const PAIRS: [string, string][] = [
  ["NVIDIA", "AMD"],
  ["Apple", "Microsoft"],
  ["Tata Consultancy Services", "Infosys"],
];

export default function ComparePage() {
  const router = useRouter();
  const { startConversation } = useConversations();
  const [first, setFirst] = useState("");
  const [second, setSecond] = useState("");

  function launch(a: string, b: string) {
    const id = startConversation(`Compare ${a.trim()} and ${b.trim()}`);
    router.push(`/chat/${id}`);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (first.trim() && second.trim()) launch(first, second);
  }

  const input =
    "h-10 w-full rounded-lg border border-input bg-card px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-primary/60 focus-visible:ring-2 focus-visible:ring-primary/20";

  return (
    <PageContainer>
      <PageHeader
        title="Compare Stocks"
        description="Runs the comparison workflow: news and financial agents for each company, then a head-to-head synthesis."
      />
      <form onSubmit={onSubmit} className="rounded-xl border border-border bg-card p-4 sm:p-5">
        <div className="grid items-end gap-3 sm:grid-cols-[1fr_auto_1fr_auto]">
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-muted-foreground">First company</span>
            <input value={first} onChange={(e) => setFirst(e.target.value)} placeholder="e.g. NVIDIA" className={input} />
          </label>
          <GitCompareArrows className="mx-auto mb-2.5 hidden h-4 w-4 text-muted-foreground sm:block" />
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-muted-foreground">Second company</span>
            <input value={second} onChange={(e) => setSecond(e.target.value)} placeholder="e.g. AMD" className={input} />
          </label>
          <button
            type="submit"
            disabled={!first.trim() || !second.trim()}
            className="h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground outline-none hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
          >
            Compare
          </button>
        </div>
      </form>
      <p className="mb-2 mt-8 text-xs font-medium uppercase tracking-wide text-muted-foreground">Popular comparisons</p>
      <div className="flex flex-wrap gap-2">
        {PAIRS.map(([a, b]) => (
          <button
            key={a + b}
            type="button"
            onClick={() => launch(a, b)}
            className="rounded-lg border border-border px-3 py-2 text-sm text-foreground/90 outline-none hover:border-primary/40 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
          >
            {a} vs {b}
          </button>
        ))}
      </div>
    </PageContainer>
  );
}
