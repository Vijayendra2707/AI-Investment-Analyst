import api, { API_BASE_URL, getAuthToken } from "./api";
import { ApiEnvelope } from "@/types/analysis";
import { ConversationDetail, ConversationSummary, Turn } from "@/types/conversation";

export async function listConversations(): Promise<ConversationSummary[]> {
  const r = await api.get<ApiEnvelope<ConversationSummary[]>>("/conversations");
  return r.data.data;
}

export async function getConversation(id: string): Promise<ConversationDetail> {
  const r = await api.get<ApiEnvelope<ConversationDetail>>(`/conversations/${encodeURIComponent(id)}`);
  return r.data.data;
}

export async function renameConversation(id: string, title: string): Promise<void> {
  await api.patch(`/conversations/${encodeURIComponent(id)}`, { title });
}

export async function deleteConversation(id: string): Promise<void> {
  await api.delete(`/conversations/${encodeURIComponent(id)}`);
}

export async function createJob(query: string, conversationId?: string): Promise<Turn> {
  const r = await api.post<ApiEnvelope<Turn>>("/jobs", { query, conversation_id: conversationId });
  return r.data.data;
}

export async function getJob(id: string): Promise<Turn> {
  const r = await api.get<ApiEnvelope<Turn>>(`/jobs/${encodeURIComponent(id)}`);
  return r.data.data;
}

export async function cancelJob(id: string): Promise<Turn> {
  const r = await api.post<ApiEnvelope<Turn>>(`/jobs/${encodeURIComponent(id)}/cancel`);
  return r.data.data;
}

export async function retryJob(id: string): Promise<Turn> {
  const r = await api.post<ApiEnvelope<Turn>>(`/jobs/${encodeURIComponent(id)}/retry`);
  return r.data.data;
}

type JobEvent = { event: "progress" | "done" | "timeout" | "gone"; data: Turn };

/**
 * Follows a job's Server-Sent Events stream. EventSource can't send the
 * Authorization header, so this reads the stream with fetch.
 * Resolves with the final job; falls back to polling if streaming fails.
 */
export async function followJob(id: string, onUpdate: (job: Turn) => void, signal: AbortSignal): Promise<Turn | null> {
  while (!signal.aborted) {
    try {
      const outcome = await streamOnce(id, onUpdate, signal);
      if (outcome !== "timeout") return outcome;
    } catch (error) {
      if (signal.aborted) return null;
      // Streaming unavailable (proxy buffering, network blip): poll instead.
      return pollJob(id, onUpdate, signal, error);
    }
  }
  return null;
}

async function streamOnce(id: string, onUpdate: (job: Turn) => void, signal: AbortSignal): Promise<Turn | null | "timeout"> {
  const response = await fetch(`${API_BASE_URL}/jobs/${encodeURIComponent(id)}/events`, {
    headers: { Authorization: `Bearer ${getAuthToken() ?? ""}` },
    signal,
  });
  if (response.status === 401) {
    window.location.href = "/login";
    return null;
  }
  if (!response.ok || !response.body) throw new Error(`Stream failed (${response.status})`);

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) throw new Error("Stream ended unexpectedly");
    buffer += decoder.decode(value, { stream: true });

    let boundary: number;
    while ((boundary = buffer.indexOf("\n\n")) >= 0) {
      const raw = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      const parsed = parseEvent(raw);
      if (!parsed) continue;
      if (parsed.event === "progress") onUpdate(parsed.data);
      else if (parsed.event === "done") {
        onUpdate(parsed.data);
        return parsed.data;
      } else if (parsed.event === "timeout") return "timeout";
      else if (parsed.event === "gone") return null;
    }
  }
}

export function parseEvent(raw: string): JobEvent | null {
  let event = "";
  let data = "";
  for (const line of raw.split("\n")) {
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) data += line.slice(5).trim();
  }
  if (!event || !data) return null;
  try {
    return { event: event as JobEvent["event"], data: JSON.parse(data) as Turn };
  } catch {
    return null;
  }
}

async function pollJob(id: string, onUpdate: (job: Turn) => void, signal: AbortSignal, cause: unknown): Promise<Turn | null> {
  console.warn("Job stream unavailable, polling instead", cause);
  while (!signal.aborted) {
    const job = await getJob(id);
    onUpdate(job);
    if (!["queued", "running"].includes(job.status)) return job;
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  return null;
}
