"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  LogOut,
  MessageSquare,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  Sun,
  X,
} from "lucide-react";

import Logo from "./Logo";
import { isActive, NAV_SECTIONS } from "./nav";
import { useAuth } from "@/components/providers/AuthProvider";
import { useConversations } from "@/components/providers/ConversationProvider";
import { useTheme } from "@/hooks/useTheme";
import { cn } from "@/lib/utils";

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapsed: () => void;
  /** Mobile drawer mode: always expanded, shows a close button */
  mobile?: boolean;
  onNavigate?: () => void;
}

function Tooltip({ label, show }: { label: string; show: boolean }) {
  if (!show) return null;
  return (
    <span
      role="tooltip"
      className="pointer-events-none absolute left-full top-1/2 z-50 ml-3 -translate-y-1/2 whitespace-nowrap rounded-md border border-border bg-popover px-2 py-1 text-xs font-medium text-popover-foreground opacity-0 shadow-md transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
    >
      {label}
    </span>
  );
}

const itemBase =
  "group relative flex h-9 items-center gap-3 rounded-lg px-2.5 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-sidebar-ring";

export default function Sidebar({ collapsed, onToggleCollapsed, mobile = false, onNavigate }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const { conversations } = useConversations();
  const { theme, toggle } = useTheme();
  const [search, setSearch] = useState("");

  const isCollapsed = collapsed && !mobile;

  const recent = useMemo(() => {
    const term = search.trim().toLowerCase();
    const list = [...conversations].sort((a, b) => b.updatedAt - a.updatedAt);
    return (term ? list.filter((c) => c.title.toLowerCase().includes(term)) : list).slice(0, 12);
  }, [conversations, search]);

  function itemClass(active: boolean) {
    return cn(
      itemBase,
      isCollapsed && "justify-center px-0",
      active
        ? "bg-sidebar-accent text-sidebar-accent-foreground"
        : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground"
    );
  }

  return (
    <aside
      className={cn(
        "flex h-full flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] duration-200 ease-out",
        mobile ? "w-72" : isCollapsed ? "w-[64px]" : "w-64"
      )}
      aria-label="Primary"
    >
      {/* Brand */}
      <div className={cn("flex h-14 items-center px-3", isCollapsed ? "justify-center" : "justify-between")}>
        <Link href="/" onClick={onNavigate} className="rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring" aria-label="AlphaFlow AI home">
          <Logo collapsed={isCollapsed} />
        </Link>
        {mobile ? (
          <button onClick={onNavigate} className="rounded-md p-1.5 text-muted-foreground hover:bg-sidebar-accent hover:text-foreground" aria-label="Close navigation">
            <X className="h-4 w-4" />
          </button>
        ) : (
          !isCollapsed && (
            <button onClick={onToggleCollapsed} className="rounded-md p-1.5 text-muted-foreground outline-none hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring" aria-label="Collapse sidebar">
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )
        )}
      </div>

      {/* New analysis */}
      <div className="px-3 pb-2">
        <button
          onClick={() => {
            router.push("/chat");
            onNavigate?.();
          }}
          className={cn(
            "group relative flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-primary text-sm font-semibold text-primary-foreground outline-none transition-colors hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar"
          )}
          aria-label="New analysis"
        >
          <Plus className="h-4 w-4" />
          {!isCollapsed && <span>New Analysis</span>}
          <Tooltip label="New Analysis" show={isCollapsed} />
        </button>
      </div>

      <div className={cn("flex min-h-0 flex-1 flex-col px-3 pb-3 [scrollbar-width:thin]", isCollapsed ? "overflow-visible" : "overflow-y-auto")}>
        {/* Navigation */}
        <nav className="space-y-4 pt-2">
          {NAV_SECTIONS.map((section) => (
            <div key={section.title}>
              {isCollapsed ? (
                <div className="mx-auto mb-1.5 h-px w-6 bg-sidebar-border" aria-hidden />
              ) : (
                <p className="mb-1 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/70">
                  {section.title}
                </p>
              )}
              <ul className="space-y-0.5">
                {section.items.map((item) => {
                  const active = isActive(pathname, item.href);
                  const Icon = item.icon;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={onNavigate}
                        aria-current={active ? "page" : undefined}
                        aria-label={isCollapsed ? item.label : undefined}
                        className={itemClass(active)}
                      >
                        <Icon className={cn("h-4 w-4 shrink-0", active && "text-primary")} />
                        {!isCollapsed && <span className="flex-1 truncate">{item.label}</span>}
                        {!isCollapsed && item.soon && (
                          <span className="rounded border border-border px-1.5 py-px text-[10px] font-medium text-muted-foreground">
                            Soon
                          </span>
                        )}
                        <Tooltip label={item.soon ? `${item.label} (soon)` : item.label} show={isCollapsed} />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        {/* Recent conversations */}
        {!isCollapsed && (
          <div className="mt-5">
            <p className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/70">
              Recent
            </p>
            {conversations.length > 3 && (
              <label className="relative mb-1.5 block">
                <span className="sr-only">Search conversations</span>
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search conversations"
                  className="h-8 w-full rounded-md border border-sidebar-border bg-transparent pl-8 pr-2 text-xs text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring"
                />
              </label>
            )}
            {recent.length === 0 ? (
              <p className="px-2.5 py-1 text-xs text-muted-foreground">
                {search ? "No matching conversations." : "No conversations yet."}
              </p>
            ) : (
              <ul className="space-y-0.5">
                {recent.map((c) => {
                  const href = `/chat/${c.id}`;
                  const active = pathname === href;
                  const pending = c.turns.some((t) => t.status === "pending");
                  return (
                    <li key={c.id}>
                      <Link
                        href={href}
                        onClick={onNavigate}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "flex h-8 items-center gap-2 rounded-md px-2.5 text-[13px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-sidebar-ring",
                          active
                            ? "bg-sidebar-accent text-sidebar-accent-foreground"
                            : "text-sidebar-foreground/75 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground"
                        )}
                      >
                        {pending ? (
                          <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-primary" aria-label="Running" />
                        ) : (
                          <MessageSquare className="h-3.5 w-3.5 shrink-0 opacity-60" />
                        )}
                        <span className="truncate">{c.title}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="space-y-0.5 border-t border-sidebar-border p-3">
        {isCollapsed && (
          <button onClick={onToggleCollapsed} className={itemClass(false)} aria-label="Expand sidebar">
            <PanelLeftOpen className="h-4 w-4" />
            <Tooltip label="Expand sidebar" show />
          </button>
        )}
        <Link href="/settings" onClick={onNavigate} aria-label={isCollapsed ? "Settings" : undefined} aria-current={isActive(pathname, "/settings") ? "page" : undefined} className={itemClass(isActive(pathname, "/settings"))}>
          <Settings className="h-4 w-4 shrink-0" />
          {!isCollapsed && <span>Settings</span>}
          <Tooltip label="Settings" show={isCollapsed} />
        </Link>
        <button onClick={toggle} className={cn(itemClass(false), "w-full")} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}>
          {theme === "dark" ? <Sun className="h-4 w-4 shrink-0" /> : <Moon className="h-4 w-4 shrink-0" />}
          {!isCollapsed && <span>{theme === "dark" ? "Light mode" : "Dark mode"}</span>}
          <Tooltip label={theme === "dark" ? "Light mode" : "Dark mode"} show={isCollapsed} />
        </button>

        <div className={cn("mt-2 flex items-center gap-2.5 rounded-lg px-1.5 py-1.5", isCollapsed && "flex-col px-0")}>
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-secondary-foreground"
            title={isCollapsed ? `${user.name} (${user.email})` : undefined}
          >
            {initials(user.name)}
          </span>
          {!isCollapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-foreground">{user.name}</p>
              <p className="truncate text-xs text-muted-foreground">{user.email}</p>
            </div>
          )}
          <button
            onClick={logout}
            className="group relative rounded-md p-1.5 text-muted-foreground outline-none hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring"
            aria-label="Log out"
          >
            <LogOut className="h-4 w-4" />
            <Tooltip label="Log out" show={isCollapsed} />
          </button>
        </div>
      </div>
    </aside>
  );
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}
