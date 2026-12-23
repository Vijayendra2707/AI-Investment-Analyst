import { ChatData } from "./analysis";

// Mirrors services/job_service.py

export type TurnStatus = "queued" | "running" | "succeeded" | "failed" | "cancelled";

export interface Stage {
  key: string;
  label: string;
  status: "running" | "done" | "failed" | "cancelled";
  started_at: number;
  finished_at: number | null;
}

/** One question in a conversation = one background analysis job. */
export interface Turn {
  id: string;
  conversation_id: string;
  query: string;
  status: TurnStatus;
  stages: Stage[];
  result?: ChatData | null;
  error: string | null;
  cancel_requested: boolean;
  created_at: number;
  started_at: number | null;
  finished_at: number | null;
  updated_at: number;
}

export interface ConversationSummary {
  id: string;
  title: string;
  created_at: number;
  updated_at: number;
  turn_count: number;
  active: boolean;
  last_status: TurnStatus | null;
  last_workflow: string | null;
  companies: string[];
  queries: string[];
}

export interface ConversationDetail {
  id: string;
  title: string;
  created_at: number;
  updated_at: number;
  turns: Turn[];
}

export function isActiveStatus(status: TurnStatus): boolean {
  return status === "queued" || status === "running";
}
