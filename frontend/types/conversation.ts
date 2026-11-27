import { ChatData } from "./analysis";

export type TurnStatus = "pending" | "success" | "error";

export interface Turn {
  id: string;
  query: string;
  status: TurnStatus;
  startedAt: number;
  finishedAt?: number;
  result?: ChatData;
  error?: string;
}

export interface Conversation {
  // Local id used in the URL
  id: string;
  // Backend thread id ("<userId>:<id>"), used for conversation memory
  threadId: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  turns: Turn[];
}
