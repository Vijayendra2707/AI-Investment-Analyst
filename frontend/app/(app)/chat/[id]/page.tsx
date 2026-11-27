"use client";

import { useParams } from "next/navigation";

import ConversationView from "@/components/chat/ConversationView";

export default function ConversationPage() {
  const params = useParams<{ id: string }>();
  return <ConversationView key={params.id} id={params.id} />;
}
