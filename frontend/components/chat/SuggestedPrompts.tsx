import { ArrowUpRight } from "lucide-react";

export const SUGGESTED_PROMPTS = [
  "Analyze NVIDIA",
  "Compare NVIDIA and AMD",
  "Analyze Reliance Industries",
  "What are the major risks associated with Apple?",
  "Analyze my portfolio",
  "Compare Infosys and TCS",
];

export default function SuggestedPrompts({
  onPick,
  disabled,
  prompts = SUGGESTED_PROMPTS,
}: {
  onPick: (prompt: string) => void;
  disabled?: boolean;
  prompts?: string[];
}) {
  return (
    <ul className="grid w-full gap-2 sm:grid-cols-2">
      {prompts.map((prompt) => (
        <li key={prompt}>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onPick(prompt)}
            className="group flex w-full items-center justify-between gap-3 rounded-lg border border-border bg-card/60 px-3.5 py-2.5 text-left text-sm text-foreground/90 outline-none transition-colors hover:border-primary/40 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          >
            <span className="truncate">{prompt}</span>
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" />
          </button>
        </li>
      ))}
    </ul>
  );
}
