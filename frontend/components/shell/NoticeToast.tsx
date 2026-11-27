"use client";

import { AlertTriangle, X } from "lucide-react";

import { useConversations } from "@/components/providers/ConversationProvider";

/** Errors from starting, retrying or managing analyses (e.g. rate limits). */
export default function NoticeToast() {
  const { notice, dismissNotice } = useConversations();
  if (!notice) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-4 print:hidden">
      <div
        role="alert"
        className="pointer-events-auto flex max-w-md items-start gap-3 rounded-lg border border-negative/30 bg-popover px-4 py-3 text-sm text-popover-foreground shadow-lg"
      >
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-negative" />
        <p className="flex-1">{notice}</p>
        <button onClick={dismissNotice} aria-label="Dismiss" className="rounded p-0.5 text-muted-foreground hover:text-foreground">
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
