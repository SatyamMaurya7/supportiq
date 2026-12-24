import { Role } from "@supportiq/db";

export const ASSIGNABLE: Record<Role, Role[]> = {
  OWNER: [Role.ADMIN, Role.MANAGER, Role.AGENT, Role.ANALYST],
  ADMIN: [Role.MANAGER, Role.AGENT, Role.ANALYST],
  MANAGER: [],
  AGENT: [],
  ANALYST: [],
};

export function canAssign(actor: Role, target: Role): boolean {
  return ASSIGNABLE[actor].includes(target);
}

export const STAFF_ROLES: Role[] = [Role.OWNER, Role.ADMIN, Role.MANAGER, Role.AGENT];
export const KB_MANAGE_ROLES: Role[] = [Role.OWNER, Role.ADMIN, Role.MANAGER];
