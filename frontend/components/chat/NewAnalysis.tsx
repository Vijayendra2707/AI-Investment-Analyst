"use client";

import { useRouter } from "next/navigation";

import Composer from "./Composer";
import SuggestedPrompts from "./SuggestedPrompts";
import { useConversations } from "@/components/providers/ConversationProvider";

export default function NewAnalysis({
  heading = "What would you like to research?",
  description = "AlphaFlow AI runs a team of research agents across company financials, recent news and risk factors, then assembles a structured investment report.",
}: {
  heading?: string;
  description?: string;
}) {
  const router = useRouter();
  const { startConversation } = useConversations();

  function start(query: string) {
    const id = startConversation(query);
    router.push(`/chat/${id}`);
  }

  return (
    <div className="mx-auto flex min-h-full w-full max-w-2xl flex-col justify-center px-4 py-12 sm:px-6">
      <div className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">{heading}</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-[15px]">{description}</p>
      </div>
      <Composer onSubmit={start} size="lg" autoFocus placeholder="Analyze NVIDIA, compare two companies, or ask about risks…" />
      <div className="mt-6">
        <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Try</p>
        <SuggestedPrompts onPick={start} />
      </div>
    </div>
  );
}
