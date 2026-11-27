"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, FileText, GitCompareArrows, History, MessageSquare, Star } from "lucide-react";

import Composer from "@/components/chat/Composer";
import SuggestedPrompts from "@/components/chat/SuggestedPrompts";
import { PageContainer } from "@/components/common/Page";
import { useAuth } from "@/components/providers/AuthProvider";
import { useConversations } from "@/components/providers/ConversationProvider";
import { formatRelativeTime } from "@/lib/format";

const SHORTCUTS = [
  { href: "/compare", label: "Compare stocks", description: "Head-to-head analysis of two companies", icon: GitCompareArrows },
  { href: "/history", label: "Analysis history", description: "Reopen, rename or delete past research", icon: History },
  { href: "/reports", label: "Saved reports", description: "Reopen, download or delete saved analyses", icon: FileText },
  { href: "/watchlist", label: "Watchlist", description: "Prices for the companies you follow", icon: Star },
];

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export default function DashboardPage() {
  const router = useRouter();
  const { user } = useAuth();
  const { conversations, startConversation } = useConversations();

  const recent = [...conversations].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 5);
  const firstName = user.name.split(" ")[0];

  function start(query: string) {
    const id = startConversation(query);
    router.push(`/chat/${id}`);
  }

  return (
    <PageContainer>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          {greeting()}, {firstName}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">Start a new company analysis or pick up where you left off.</p>
      </div>

      <div className="rounded-xl border border-border bg-card p-4 sm:p-5">
        <Composer onSubmit={start} placeholder="Analyze a company, e.g. Analyze NVIDIA" />
        <div className="mt-4">
          <SuggestedPrompts onPick={start} />
        </div>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_320px]">
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground">Recent analyses</h2>
            {conversations.length > 0 && (
              <Link href="/history" className="text-xs text-muted-foreground hover:text-foreground">
                View all
              </Link>
            )}
          </div>
          {recent.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border px-6 py-10 text-center text-sm text-muted-foreground">
              Your analyses will appear here.
            </div>
          ) : (
            <ul className="divide-y divide-border rounded-xl border border-border bg-card">
              {recent.map((c) => {
                const pending = c.turns.some((t) => t.status === "pending");
                return (
                  <li key={c.id}>
                    <Link
                      href={`/chat/${c.id}`}
                      className="group flex items-center gap-3 px-4 py-3 outline-none hover:bg-accent/40 focus-visible:bg-accent/40"
                    >
                      <MessageSquare className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate text-sm text-foreground">{c.title}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {pending ? "Running…" : formatRelativeTime(c.updatedAt)}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section>
          <h2 className="mb-3 text-sm font-semibold text-foreground">Shortcuts</h2>
          <ul className="space-y-2">
            {SHORTCUTS.map((s) => (
              <li key={s.href}>
                <Link
                  href={s.href}
                  className="flex items-start gap-3 rounded-xl border border-border bg-card px-4 py-3 outline-none transition-colors hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <s.icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <span>
                    <span className="block text-sm font-medium text-foreground">{s.label}</span>
                    <span className="block text-xs text-muted-foreground">{s.description}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </PageContainer>
  );
}
