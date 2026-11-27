import api from "./api";
import { ApiEnvelope, ChatData } from "@/types/analysis";
import { ChatRequest } from "@/types/chat";

export async function sendMessage(request: ChatRequest): Promise<ChatData> {
  const response = await api.post<ApiEnvelope<ChatData>>("/chat", request);
  return response.data.data;
}

export async function resetConversation(threadId: string): Promise<void> {
  await api.post("/conversation/reset", { thread_id: threadId });
}
