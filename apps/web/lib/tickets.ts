import type { TicketCategory, TicketPriority, TicketStatus } from "@/lib/api";

export const STATUS_LABEL: Record<TicketStatus, string> = {
  NEW: "New",
  OPEN: "Open",
  IN_PROGRESS: "In progress",
  WAITING_CUSTOMER: "Waiting for customer",
  ESCALATED: "Escalated",
  RESOLVED: "Resolved",
  CLOSED: "Closed",
  REOPENED: "Reopened",
};

export const PRIORITY_LABEL: Record<TicketPriority, string> = {
  LOW: "Low", MEDIUM: "Medium", HIGH: "High", URGENT: "Urgent",
};

export const CATEGORY_LABEL: Record<TicketCategory, string> = {
  ORDER: "Order",
  PAYMENT: "Payment",
  DELIVERY: "Delivery",
  PRODUCT: "Product",
  RETURN_REFUND: "Return / refund",
  TECHNICAL: "Technical",
  GENERAL: "General",
};

export const CATEGORIES = Object.keys(CATEGORY_LABEL) as TicketCategory[];
export const PRIORITIES = Object.keys(PRIORITY_LABEL) as TicketPriority[];

export const statusStyle: Record<TicketStatus, string> = {
  NEW: "bg-sky-500/15 text-sky-600 dark:text-sky-400",
  OPEN: "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300",
  IN_PROGRESS: "bg-violet-500/15 text-violet-600 dark:text-violet-300",
  WAITING_CUSTOMER: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  ESCALATED: "bg-red-500/15 text-red-600 dark:text-red-400",
  RESOLVED: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  CLOSED: "bg-slate-500/15 text-slate-600 dark:text-slate-300",
  REOPENED: "bg-orange-500/15 text-orange-600 dark:text-orange-400",
};

export const priorityStyle: Record<TicketPriority, string> = {
  LOW: "bg-slate-500/15 text-slate-600 dark:text-slate-300",
  MEDIUM: "bg-sky-500/15 text-sky-600 dark:text-sky-400",
  HIGH: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  URGENT: "bg-red-500/15 text-red-600 dark:text-red-400",
};

export function fmtDuration(sec: number | null): string {
  if (sec === null || sec === undefined) return "-";
  if (sec < 60) return `${Math.round(sec)}s`;
  if (sec < 3600) return `${Math.round(sec / 60)} min`;
  if (sec < 86400) return `${(sec / 3600).toFixed(1)} h`;
  return `${(sec / 86400).toFixed(1)} d`;
}