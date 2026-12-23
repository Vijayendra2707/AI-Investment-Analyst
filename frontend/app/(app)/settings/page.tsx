"use client";

import { Moon, Sun } from "lucide-react";

import { PageContainer, PageHeader } from "@/components/common/Page";
import { useAuth } from "@/components/providers/AuthProvider";
import { useConversations } from "@/components/providers/ConversationProvider";
import { useTheme } from "@/hooks/useTheme";
import { cn } from "@/lib/utils";

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-4 border-b border-border py-6 last:border-0 md:grid-cols-[220px_1fr]">
      <div>
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
        {description && <p className="mt-1 text-xs text-muted-foreground">{description}</p>}
      </div>
      <div>{children}</div>
    </section>
  );
}

export default function SettingsPage() {
  const { user, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const { conversations, clearAll } = useConversations();

  return (
    <PageContainer>
      <PageHeader title="Settings" />

      <Section title="Profile">
        <dl className="space-y-2 text-sm">
          <div className="flex gap-3">
            <dt className="w-16 text-muted-foreground">Name</dt>
            <dd className="text-foreground">{user.name}</dd>
          </div>
          <div className="flex gap-3">
            <dt className="w-16 text-muted-foreground">Email</dt>
            <dd className="text-foreground">{user.email}</dd>
          </div>
        </dl>
      </Section>

      <Section title="Appearance">
        <div role="radiogroup" aria-label="Theme" className="inline-flex rounded-lg border border-border p-0.5">
          {(["dark", "light"] as const).map((option) => (
            <button
              key={option}
              role="radio"
              aria-checked={theme === option}
              onClick={() => setTheme(option)}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm capitalize outline-none focus-visible:ring-2 focus-visible:ring-ring",
                theme === option ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {option === "dark" ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
              {option}
            </button>
          ))}
        </div>
      </Section>

      <Section title="Data" description="Conversations and analysis results are stored on the server with your account.">
        <p className="mb-3 text-sm text-muted-foreground">
          {conversations.length} saved {conversations.length === 1 ? "conversation" : "conversations"}.
        </p>
        <button
          type="button"
          disabled={conversations.length === 0}
          onClick={() => {
            if (window.confirm("Delete all conversations and their analyses? This can't be undone.")) void clearAll();
          }}
          className="h-9 rounded-lg border border-negative/40 px-3 text-sm font-medium text-negative outline-none hover:bg-negative/10 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
        >
          Clear history
        </button>
      </Section>

      <Section title="Session">
        <button
          type="button"
          onClick={logout}
          className="h-9 rounded-lg border border-border px-3 text-sm font-medium text-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
        >
          Log out
        </button>
      </Section>
    </PageContainer>
  );
}
