"use client";

import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { useAuth } from "./AuthProvider";
import {
  clearConversations,
  loadConversations,
  newId,
  saveConversations,
  titleFromQuery,
} from "@/lib/conversation-storage";
import { getErrorMessage } from "@/services/auth";
import { resetConversation, sendMessage } from "@/services/chat";
import { Conversation, Turn } from "@/types/conversation";

interface ConversationContextValue {
  conversations: Conversation[];
  getConversation: (id: string) => Conversation | undefined;
  /** Creates a conversation, sends the first query, returns the new id. */
  startConversation: (query: string) => string;
  ask: (conversationId: string, query: string) => void;
  retry: (conversationId: string, turnId: string) => void;
  rename: (conversationId: string, title: string) => void;
  remove: (conversationId: string) => void;
  clearAll: () => void;
}

const ConversationContext = createContext<ConversationContextValue | null>(null);

export function useConversations(): ConversationContextValue {
  const value = useContext(ConversationContext);
  if (!value) throw new Error("useConversations must be used inside <ConversationProvider>");
  return value;
}

export default function ConversationProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [conversations, setConversations] = useState<Conversation[]>(() =>
    loadConversations(user.id)
  );

  // Latest state for callbacks that run after awaits.
  const stateRef = useRef(conversations);
  useEffect(() => {
    stateRef.current = conversations;
    saveConversations(user.id, conversations);
  }, [conversations, user.id]);

  const updateTurn = useCallback(
    (conversationId: string, turnId: string, patch: Partial<Turn>) => {
      setConversations((prev) =>
        prev.map((c) =>
          c.id !== conversationId
            ? c
            : {
                ...c,
                updatedAt: Date.now(),
                turns: c.turns.map((t) => (t.id === turnId ? { ...t, ...patch } : t)),
              }
        )
      );
    },
    []
  );

  const run = useCallback(
    async (conversationId: string, threadId: string, turnId: string, query: string) => {
      try {
        const result = await sendMessage({ thread_id: threadId, query });
        updateTurn(conversationId, turnId, { status: "success", result, finishedAt: Date.now() });
      } catch (error) {
        updateTurn(conversationId, turnId, {
          status: "error",
          error: getErrorMessage(error),
          finishedAt: Date.now(),
        });
      }
    },
    [updateTurn]
  );

  const startConversation = useCallback(
    (query: string) => {
      const id = newId();
      const threadId = `${user.id}:${id}`;
      const turn: Turn = { id: newId(), query, status: "pending", startedAt: Date.now() };
      const conversation: Conversation = {
        id,
        threadId,
        title: titleFromQuery(query),
        createdAt: Date.now(),
        updatedAt: Date.now(),
        turns: [turn],
      };
      setConversations((prev) => [conversation, ...prev]);
      void run(id, threadId, turn.id, query);
      return id;
    },
    [run, user.id]
  );

  const ask = useCallback(
    (conversationId: string, query: string) => {
      const conversation = stateRef.current.find((c) => c.id === conversationId);
      if (!conversation) return;
      const turn: Turn = { id: newId(), query, status: "pending", startedAt: Date.now() };
      setConversations((prev) =>
        prev.map((c) =>
          c.id === conversationId ? { ...c, updatedAt: Date.now(), turns: [...c.turns, turn] } : c
        )
      );
      void run(conversationId, conversation.threadId, turn.id, query);
    },
    [run]
  );

  const retry = useCallback(
    (conversationId: string, turnId: string) => {
      const conversation = stateRef.current.find((c) => c.id === conversationId);
      const turn = conversation?.turns.find((t) => t.id === turnId);
      if (!conversation || !turn) return;
      updateTurn(conversationId, turnId, {
        status: "pending",
        error: undefined,
        result: undefined,
        startedAt: Date.now(),
        finishedAt: undefined,
      });
      void run(conversationId, conversation.threadId, turnId, turn.query);
    },
    [run, updateTurn]
  );

  const rename = useCallback((conversationId: string, title: string) => {
    const clean = title.trim();
    if (!clean) return;
    setConversations((prev) =>
      prev.map((c) => (c.id === conversationId ? { ...c, title: clean.slice(0, 80) } : c))
    );
  }, []);

  const remove = useCallback((conversationId: string) => {
    const conversation = stateRef.current.find((c) => c.id === conversationId);
    setConversations((prev) => prev.filter((c) => c.id !== conversationId));
    // Clear server-side conversation memory too; ignore failures.
    if (conversation) resetConversation(conversation.threadId).catch(() => {});
  }, []);

  const clearAll = useCallback(() => {
    stateRef.current.forEach((c) => resetConversation(c.threadId).catch(() => {}));
    clearConversations(user.id);
    setConversations([]);
  }, [user.id]);

  const getConversation = useCallback(
    (id: string) => conversations.find((c) => c.id === id),
    [conversations]
  );

  const value = useMemo(
    () => ({
      conversations,
      getConversation,
      startConversation,
      ask,
      retry,
      rename,
      remove,
      clearAll,
    }),
    [conversations, getConversation, startConversation, ask, retry, rename, remove, clearAll]
  );

  return <ConversationContext.Provider value={value}>{children}</ConversationContext.Provider>;
}
