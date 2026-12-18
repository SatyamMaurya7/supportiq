import type { Role } from "@/lib/api";

export const ASSIGNABLE: Record<Role, Role[]> = {
  OWNER: ["ADMIN", "MANAGER", "AGENT", "ANALYST"],
  ADMIN: ["MANAGER", "AGENT", "ANALYST"],
  MANAGER: [],
  AGENT: [],
  ANALYST: [],
};

export const canAssign = (actor: Role, target: Role) => ASSIGNABLE[actor].includes(target);

export const roleLabel = (r: string) => r.charAt(0) + r.slice(1).toLowerCase();

export const selectClass =
  "h-9 rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

  export const STAFF: Role[] = ["OWNER", "ADMIN", "MANAGER", "AGENT"];