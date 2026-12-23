"use client";

import { FormEvent, KeyboardEvent, useLayoutEffect, useRef, useState } from "react";
import { ArrowUp, Loader2 } from "lucide-react";

import { cn } from "@/lib/utils";

interface ComposerProps {
  onSubmit: (query: string) => void;
  busy?: boolean;
  placeholder?: string;
  size?: "lg" | "md";
  autoFocus?: boolean;
  hint?: string;
}

const MAX_HEIGHT = 220;

export default function Composer({
  onSubmit,
  busy = false,
  placeholder = "Ask about any public company…",
  size = "md",
  autoFocus = false,
  hint,
}: ComposerProps) {
  const [value, setValue] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);

  // Auto-resize to content.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`;
  }, [value]);

  const canSubmit = value.trim().length > 0 && !busy;

  function submit(event?: FormEvent) {
    event?.preventDefault();
    if (!canSubmit) return;
    onSubmit(value.trim());
    setValue("");
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  }

  return (
    <form onSubmit={submit} className="w-full">
      <div
        className={cn(
          "flex items-end gap-2 rounded-xl border border-input bg-card shadow-sm transition-colors focus-within:border-primary/60 focus-within:ring-2 focus-within:ring-primary/20",
          size === "lg" ? "p-3" : "p-2"
        )}
      >
        <label htmlFor="composer" className="sr-only">
          Research query
        </label>
        <textarea
          id="composer"
          ref={ref}
          rows={1}
          value={value}
          autoFocus={autoFocus}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          maxLength={2000}
          className={cn(
            "max-h-[220px] min-h-[24px] flex-1 resize-none bg-transparent px-2 text-foreground outline-none placeholder:text-muted-foreground",
            size === "lg" ? "py-2 text-base" : "py-1.5 text-sm"
          )}
        />
        <button
          type="submit"
          disabled={!canSubmit}
          aria-label={busy ? "Analysis running" : "Submit query"}
          className={cn(
            "flex shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground outline-none transition-colors hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:cursor-not-allowed disabled:opacity-40",
            size === "lg" ? "h-10 w-10" : "h-8 w-8"
          )}
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
        </button>
      </div>
      <p className="mt-1.5 px-1 text-[11px] text-muted-foreground">
        {hint ?? "Enter to send · Shift+Enter for a new line"}
      </p>
    </form>
  );
}
