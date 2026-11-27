"use client";

import { ReactNode } from "react";

import AuthProvider from "@/components/providers/AuthProvider";
import ConversationProvider from "@/components/providers/ConversationProvider";
import WatchlistProvider from "@/components/providers/WatchlistProvider";
import AppShell from "@/components/shell/AppShell";

export default function AuthenticatedLayout({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <ConversationProvider>
        <WatchlistProvider>
          <AppShell>{children}</AppShell>
        </WatchlistProvider>
      </ConversationProvider>
    </AuthProvider>
  );
}
