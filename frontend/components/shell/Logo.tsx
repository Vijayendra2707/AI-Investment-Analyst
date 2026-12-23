import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary ring-1 ring-primary/25",
        className
      )}
      aria-hidden
    >
      <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 17l5-6 4 3 6-8" />
        <path d="M14 6h4v4" />
        <path d="M3 21h18" opacity={0.45} />
      </svg>
    </span>
  );
}

export default function Logo({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      {!collapsed && (
        <span className="truncate text-[15px] font-semibold tracking-tight text-foreground">
          AlphaFlow <span className="text-primary">AI</span>
        </span>
      )}
    </span>
  );
}
