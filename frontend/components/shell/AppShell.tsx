"use client";

import Link from "next/link";
import { ReactNode, useState } from "react";
import { Menu, Plus } from "lucide-react";

import Logo from "./Logo";
import NoticeToast from "./NoticeToast";
import Sidebar from "./Sidebar";
import { cn } from "@/lib/utils";

const COLLAPSED_KEY = "af-sidebar-collapsed";

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

export default function AppShell({ children }: { children: ReactNode }) {
  // AppShell only mounts on the client after auth resolves, so reading storage here is safe.
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);

  function toggleCollapsed() {
    setCollapsed((value) => {
      try {
        localStorage.setItem(COLLAPSED_KEY, value ? "0" : "1");
      } catch {
        // ignore
      }
      return !value;
    });
  }

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-background text-foreground print:block print:h-auto print:overflow-visible">
      {/* Desktop sidebar */}
      <div className="hidden shrink-0 md:block print:hidden">
        <Sidebar collapsed={collapsed} onToggleCollapsed={toggleCollapsed} />
      </div>

      {/* Mobile drawer */}
      <div
        className={cn(
          "fixed inset-0 z-40 md:hidden print:hidden",
          mobileOpen ? "pointer-events-auto" : "pointer-events-none"
        )}
        aria-hidden={!mobileOpen}
      >
        <div
          className={cn(
            "absolute inset-0 bg-black/50 transition-opacity duration-200",
            mobileOpen ? "opacity-100" : "opacity-0"
          )}
          onClick={() => setMobileOpen(false)}
        />
        <div
          className={cn(
            "absolute inset-y-0 left-0 transition-transform duration-200 ease-out",
            mobileOpen ? "translate-x-0" : "-translate-x-full"
          )}
          role="dialog"
          aria-modal="true"
          aria-label="Navigation"
          inert={!mobileOpen}
        >
          <Sidebar mobile collapsed={false} onToggleCollapsed={toggleCollapsed} onNavigate={() => setMobileOpen(false)} />
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col print:block">
        {/* Mobile top bar */}
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-border px-4 md:hidden print:hidden">
          <button
            onClick={() => setMobileOpen(true)}
            className="-ml-1.5 rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
            aria-label="Open navigation"
            aria-expanded={mobileOpen}
          >
            <Menu className="h-5 w-5" />
          </button>
          <Link href="/" aria-label="AlphaFlow AI home">
            <Logo />
          </Link>
          <Link href="/chat" className="-mr-1.5 rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground" aria-label="New analysis">
            <Plus className="h-5 w-5" />
          </Link>
        </header>

        <main className="relative min-h-0 flex-1 overflow-y-auto print:block print:h-auto print:overflow-visible">{children}</main>
        <NoticeToast />
      </div>
    </div>
  );
}
