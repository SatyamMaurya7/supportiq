export const STATUSES = [
  "NEW", "OPEN", "IN_PROGRESS", "WAITING_CUSTOMER", "ESCALATED", "RESOLVED", "CLOSED", "REOPENED",
] as const;
export const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;
export const CATEGORIES = [
  "ORDER", "PAYMENT", "DELIVERY", "PRODUCT", "RETURN_REFUND", "TECHNICAL", "GENERAL",
] as const;

export type TicketStatusName = (typeof STATUSES)[number];

// Ticket ka lifecycle. Is table ke bahar ka koi bhi jump 409 deta hai.
export const TRANSITIONS: Record<TicketStatusName, readonly TicketStatusName[]> = {
  NEW: ["OPEN", "IN_PROGRESS", "ESCALATED", "RESOLVED", "CLOSED"],
  OPEN: ["IN_PROGRESS", "WAITING_CUSTOMER", "ESCALATED", "RESOLVED", "CLOSED"],
  IN_PROGRESS: ["OPEN", "WAITING_CUSTOMER", "ESCALATED", "RESOLVED", "CLOSED"],
  WAITING_CUSTOMER: ["OPEN", "IN_PROGRESS", "ESCALATED", "RESOLVED", "CLOSED"],
  ESCALATED: ["IN_PROGRESS", "WAITING_CUSTOMER", "RESOLVED", "CLOSED"],
  RESOLVED: ["CLOSED", "REOPENED"],
  CLOSED: ["REOPENED"],
  REOPENED: ["IN_PROGRESS", "WAITING_CUSTOMER", "ESCALATED", "RESOLVED", "CLOSED"],
};

export const ACTIVE: readonly TicketStatusName[] = [
  "NEW", "OPEN", "IN_PROGRESS", "WAITING_CUSTOMER", "ESCALATED", "REOPENED",
];