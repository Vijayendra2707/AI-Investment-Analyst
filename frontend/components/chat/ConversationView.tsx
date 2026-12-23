"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

import Composer from "./Composer";
import TurnView from "./TurnView";
import { Skeleton, Unavailable } from "@/components/analysis/primitives";
import { useConversations } from "@/components/providers/ConversationProvider";
import { isActiveStatus } from "@/types/conversation";

const FOLLOW_UPS = [
  "Why is the valuation where it is?",
  "What are its biggest competitors?",
  "Explain the major risks",
  "Latest news",
];

export default function ConversationView({ id }: { id: string }) {
  const { loadConversation, conversationState, ask, retry, cancel } = useConversations();
  const { detail: conversation, error, loading } = conversationState(id);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadConversation(id);
  }, [id, loadConversation]);

  const turnCount = conversation?.turns.length ?? 0;
  const busy = conversation?.turns.some((t) => isActiveStatus(t.status)) ?? false;

  // Scroll to the newest turn when one is added.
  useEffect(() => {
    if (turnCount > 1) endRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [turnCount]);

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl space-y-4 px-4 pt-6 sm:px-6">
        <Skeleton className="ml-auto h-10 w-48 rounded-2xl" />
        <Skeleton className="h-24 w-full rounded-xl" />
      </div>
    );
  }

  if (!conversation) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <Unavailable title="Conversation not found">
          {error && error !== "Conversation not found" ? `${error} ` : "It may have been deleted. "}
          <Link href="/chat" className="text-primary underline-offset-2 hover:underline">
            Start a new analysis
          </Link>
          .
        </Unavailable>
      </div>
    );
  }

  const lastTurn = conversation.turns[conversation.turns.length - 1];
  const showSuggestions = !busy && lastTurn?.status === "succeeded" && lastTurn.result?.workflow !== "portfolio";

  return (
    <div className="flex min-h-full flex-col">
      <div className="mx-auto w-full max-w-5xl flex-1 space-y-10 px-4 pb-8 pt-6 sm:px-6">
        <h1 className="sr-only">{conversation.title}</h1>
        {conversation.turns.map((turn, index) => (
          <div key={turn.id} ref={index === conversation.turns.length - 1 ? endRef : undefined} className="scroll-mt-4">
            <TurnView turn={turn} onRetry={() => retry(turn)} onCancel={() => cancel(turn)} />
          </div>
        ))}
      </div>

      <div className="sticky bottom-0 border-t border-border bg-background/95 backdrop-blur-sm print:hidden">
        <div className="mx-auto w-full max-w-3xl px-4 pb-3 pt-3 sm:px-6">
          {showSuggestions && (
            <div className="mb-2 flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
              {FOLLOW_UPS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => ask(conversation.id, prompt)}
                  className="shrink-0 rounded-full border border-border px-3 py-1 text-xs text-muted-foreground outline-none transition-colors hover:border-primary/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}
          <Composer
            onSubmit={(query) => ask(conversation.id, query)}
            busy={busy}
            placeholder={busy ? "Waiting for the agents to finish…" : "Ask a follow-up question…"}
            hint="Follow-ups keep the companies from this conversation in context · AI research, not financial advice"
          />
        </div>
      </div>
    </div>
  );
}
