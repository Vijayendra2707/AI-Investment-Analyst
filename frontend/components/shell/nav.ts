import {
  BarChart3,
  Briefcase,
  FileText,
  GitCompareArrows,
  History,
  LayoutDashboard,
  LucideIcon,
  MessageSquareText,
  ScanSearch,
  Star,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Shown as a small tag when the feature has no backend support yet */
  soon?: boolean;
}

export interface NavSection {
  title: string;
  items: NavItem[];
}

export const NAV_SECTIONS: NavSection[] = [
  {
    title: "Workspace",
    items: [
      { label: "Dashboard", href: "/", icon: LayoutDashboard },
      { label: "AI Chat", href: "/chat", icon: MessageSquareText },
      { label: "Compare Stocks", href: "/compare", icon: GitCompareArrows },
    ],
  },
  {
    title: "Investments",
    items: [
      { label: "My Portfolio", href: "/portfolio", icon: Briefcase },
      { label: "Watchlist", href: "/watchlist", icon: Star },
      { label: "Market Screener", href: "/screener", icon: ScanSearch },
    ],
  },
  {
    title: "Library",
    items: [
      { label: "Saved Reports", href: "/reports", icon: FileText },
      { label: "Analysis History", href: "/history", icon: History },
    ],
  },
];

export const LOGO_ICON = BarChart3;

export function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}
