"use client";

import { useRouter } from "next/navigation";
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

import { getErrorMessage } from "@/services/auth";
import {
  cancelJob,
  createJob,
  deleteConversation,
  followJob,
  getConversation,
  listConversations,
  renameConversation,
  retryJob,
} from "@/services/conversations";
import { ConversationDetail, ConversationSummary, isActiveStatus, Turn } from "@/types/conversation";

interface DetailState {
  detail: ConversationDetail | null;
  error: string | null;
}

interface ConversationContextValue {
  conversations: ConversationSummary[];
  conversationsLoaded: boolean;
  /** Fetch a conversation's turns (once; later updates arrive via job streams). */
  loadConversation: (id: string) => void;
  conversationState: (id: string) => DetailState & { loading: boolean };
  startConversation: (query: string) => Promise<string>;
  ask: (conversationId: string, query: string) => Promise<void>;
  retry: (turn: Turn) => Promise<void>;
  cancel: (turn: Turn) => Promise<void>;
  rename: (conversationId: string, title: string) => Promise<void>;
  remove: (conversationId: string) => Promise<void>;
  clearAll: () => Promise<void>;
  notice: string | null;
  dismissNotice: () => void;
}

const ConversationContext = createContext<ConversationContextValue | null>(null);

export function useConversations(): ConversationContextValue {
  const value = useContext(ConversationContext);
  if (!value) throw new Error("useConversations must be used inside <ConversationProvider>");
  return value;
}

/** Starts a new analysis and opens its conversation page; errors show as a notice. */
export function useStartAnalysis() {
  const router = useRouter();
  const { startConversation } = useConversations();
  return useCallback(
    async (query: string) => {
      try {
        const id = await startConversation(query);
        router.push(`/chat/${id}`);
      } catch {
        // startConversation already set the notice.
      }
    },
    [router, startConversation]
  );
}

/**
 * Conversations live on the server (see /conversations and /jobs). Each turn
 * is a background job; running jobs are followed over Server-Sent Events, so
 * a reload or navigation just reconnects.
 */
export default function ConversationProvider({ children }: { children: ReactNode }) {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [conversationsLoaded, setConversationsLoaded] = useState(false);
  const [details, setDetails] = useState<Record<string, DetailState>>({});
  const [notice, setNotice] = useState<string | null>(null);

  const followers = useRef(new Map<string, AbortController>());
  const requested = useRef(new Set<string>());

  const refreshList = useCallback(() => {
    listConversations()
      .then((list) => {
        setConversations(list);
        setConversationsLoaded(true);
      })
      .catch(() => setConversationsLoaded(true));
  }, []);

  useEffect(() => {
    refreshList();
    const map = followers.current;
    return () => {
      map.forEach((controller) => controller.abort());
      map.clear();
    };
  }, [refreshList]);

  const upsertTurn = useCallback((job: Turn) => {
    setDetails((prev) => {
      const current = prev[job.conversation_id]?.detail;
      if (!current) return prev;
      const exists = current.turns.some((t) => t.id === job.id);
      const turns = exists
        ? current.turns.map((t) => (t.id === job.id ? { ...t, ...job, result: job.result ?? t.result } : t))
        : [...current.turns, job];
      return { ...prev, [job.conversation_id]: { detail: { ...current, turns, updated_at: job.updated_at }, error: null } };
    });
  }, []);

  const follow = useCallback(
    (job: Turn) => {
      if (!isActiveStatus(job.status) || followers.current.has(job.id)) return;
      const controller = new AbortController();
      followers.current.set(job.id, controller);
      followJob(job.id, upsertTurn, controller.signal)
        .catch(() => undefined)
        .finally(() => {
          followers.current.delete(job.id);
          if (!controller.signal.aborted) refreshList();
        });
    },
    [refreshList, upsertTurn]
  );

  const loadDetail = useCallback(
    (id: string) => {
      getConversation(id)
        .then((detail) => {
          setDetails((prev) => ({ ...prev, [id]: { detail, error: null } }));
          detail.turns.forEach(follow);
        })
        .catch((err) => setDetails((prev) => ({ ...prev, [id]: { detail: null, error: getErrorMessage(err) } })));
    },
    [follow]
  );

  const conversationState = useCallback(
    (id: string) => {
      const state = details[id];
      return { detail: state?.detail ?? null, error: state?.error ?? null, loading: !state };
    },
    [details]
  );

  const loadConversation = useCallback(
    (id: string) => {
      if (requested.current.has(id)) return;
      requested.current.add(id);
      loadDetail(id);
    },
    [loadDetail]
  );

  const startConversation = useCallback(
    async (query: string) => {
      try {
        const job = await createJob(query);
        requested.current.add(job.conversation_id);
        setDetails((prev) => ({
          ...prev,
          [job.conversation_id]: {
            detail: { id: job.conversation_id, title: query, created_at: job.created_at, updated_at: job.updated_at, turns: [job] },
            error: null,
          },
        }));
        follow(job);
        refreshList();
        return job.conversation_id;
      } catch (err) {
        setNotice(getErrorMessage(err));
        throw err;
      }
    },
    [follow, refreshList]
  );

  const ask = useCallback(
    async (conversationId: string, query: string) => {
      try {
        const job = await createJob(query, conversationId);
        upsertTurn(job);
        follow(job);
        refreshList();
      } catch (err) {
        setNotice(getErrorMessage(err));
      }
    },
    [follow, refreshList, upsertTurn]
  );

  const retry = useCallback(
    async (turn: Turn) => {
      try {
        const job = await retryJob(turn.id);
        upsertTurn({ ...job, result: null });
        follow(job);
      } catch (err) {
        setNotice(getErrorMessage(err));
      }
    },
    [follow, upsertTurn]
  );

  const cancel = useCallback(
    async (turn: Turn) => {
      try {
        const job = await cancelJob(turn.id);
        followers.current.get(turn.id)?.abort();
        followers.current.delete(turn.id);
        upsertTurn(job);
        refreshList();
      } catch (err) {
        setNotice(getErrorMessage(err));
      }
    },
    [refreshList, upsertTurn]
  );

  const rename = useCallback(
    async (conversationId: string, title: string) => {
      const clean = title.trim();
      if (!clean) return;
      try {
        await renameConversation(conversationId, clean.slice(0, 120));
        setConversations((prev) => prev.map((c) => (c.id === conversationId ? { ...c, title: clean } : c)));
        setDetails((prev) => {
          const d = prev[conversationId]?.detail;
          return d ? { ...prev, [conversationId]: { detail: { ...d, title: clean }, error: null } } : prev;
        });
      } catch (err) {
        setNotice(getErrorMessage(err));
      }
    },
    []
  );

  const remove = useCallback(async (conversationId: string) => {
    try {
      await deleteConversation(conversationId);
      setConversations((prev) => prev.filter((c) => c.id !== conversationId));
      setDetails((prev) => {
        const next = { ...prev };
        delete next[conversationId];
        return next;
      });
    } catch (err) {
      setNotice(getErrorMessage(err));
    }
  }, []);

  const clearAll = useCallback(async () => {
    const ids = conversations.map((c) => c.id);
    for (const id of ids) {
      await remove(id);
    }
  }, [conversations, remove]);

  const value = useMemo(
    () => ({
      conversations,
      conversationsLoaded,
      loadConversation,
      conversationState,
      startConversation,
      ask,
      retry,
      cancel,
      rename,
      remove,
      clearAll,
      notice,
      dismissNotice: () => setNotice(null),
    }),
    [conversations, conversationsLoaded, loadConversation, conversationState, startConversation, ask, retry, cancel, rename, remove, clearAll, notice]
  );

  return <ConversationContext.Provider value={value}>{children}</ConversationContext.Provider>;
}
