export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export type Membership = {
  role: "OWNER" | "ADMIN" | "MANAGER" | "AGENT" | "ANALYST";
  org: { id: string; name: string; slug: string; status: "PENDING" | "APPROVED" | "REJECTED" | "SUSPENDED" };
};

export type Me = {
  id: string;
  email: string;
  name: string;
  isSuperAdmin: boolean;
  memberships: Membership[];
};

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Something went wrong");
  return data as T;
}

export type AdminOrg = {
  id: string;
  name: string;
  slug: string;
  email: string;
  website: string | null;
  category: string | null;
  status: "PENDING" | "APPROVED" | "REJECTED" | "SUSPENDED";
  createdAt: string;
  _count: { memberships: number };
  memberships: { user: { name: string; email: string } }[];
};

export type Role = Membership["role"];

export type Member = {
  id: string;
  role: Role;
  isActive: boolean;
  createdAt: string;
  user: { id: string; name: string; email: string };
};

export type PendingInvite = {
  id: string;
  email: string;
  role: Role;
  expiresAt: string;
  createdAt: string;
};

export type AuditEntry = {
  id: string;
  action: string;
  entity: string | null;
  createdAt: string;
  actor: { name: string; email: string } | null;
};

export type Role = Membership["role"];

export type Member = {
  id: string;
  role: Role;
  isActive: boolean;
  createdAt: string;
  user: { id: string; name: string; email: string };
};

export type PendingInvite = {
  id: string;
  email: string;
  role: Role;
  expiresAt: string;
  createdAt: string;
};

export type AuditEntry = {
  id: string;
  action: string;
  entity: string | null;
  createdAt: string;
  actor: { name: string; email: string } | null;
};

export type ChatMessage = {
  id: string;
  conversationId: string;
  senderType: "CUSTOMER" | "AI" | "AGENT" | "SYSTEM";
  body: string;
  isInternal: boolean;
  createdAt: string;
  sender: { id: string; name: string } | null;
};

export type ConversationItem = {
  id: string;
  channel: "WEB" | "WHATSAPP";
  status: "OPEN" | "CLOSED";
  mode: "AI" | "HUMAN_REQUESTED" | "HUMAN";
  subject: string | null;
  lastMessageAt: string;
  createdAt: string;
  closedAt: string | null;
  customer: { id: string; name: string; email: string | null; phone: string | null };
  assignedTo: { id: string; name: string } | null;
  messages?: { body: string; senderType: ChatMessage["senderType"]; createdAt: string }[];
};

export type CustomerItem = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  createdAt: string;
  _count?: { conversations: number };
};

export type Assignee = { id: string; name: string; role: Role };
export type KnowledgeDoc = {
  id: string;
  title: string;
  sourceType: "FILE" | "TEXT";
  fileName: string | null;
  sizeBytes: number;
  status: "PROCESSING" | "READY" | "FAILED";
  error: string | null;
  chunkCount: number;
  createdAt: string;
  updatedAt: string;
};

export type SearchHit = {
  text: string;
  title: string;
  documentId: string;
  chunkIndex: number;
  score: number;
};

export type ChatSource = { documentId: string; title: string; score: number };

export type ChatReply = {
  answer: string;
  needsHuman: boolean;
  sources: ChatSource[];
  reason: string;
};
export type WidgetSettings = {
  widgetKey: string;
  widgetEnabled: boolean;
  widgetGreeting: string | null;
  allowedDomains: string[];
};

export type WidgetSettings = {
  widgetKey: string;
  widgetEnabled: boolean;
  widgetGreeting: string | null;
  allowedDomains: string[];
};
