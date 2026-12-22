import type { Role, User } from "../types/api";

/** Hierarchy, highest first: super admin > admin (brands) > sub brand admin (owns sub-brands) > manager (sales). */
export const ROLES: Role[] = ["super_admin", "admin", "sub_brand_admin", "manager"];
export const ROLE_RANK: Record<Role, number> = { manager: 2, sub_brand_admin: 3, admin: 4, super_admin: 5 };
export const ROLE_LABEL: Record<Role, string> = {
  super_admin: "Super admin", admin: "Admin", sub_brand_admin: "Sub brand admin", manager: "Manager",
};

export const atLeast = (user: Pick<User, "role"> | null | undefined, min: Role) =>
  !!user && ROLE_RANK[user.role] >= ROLE_RANK[min];

/** Roles this user may create: strictly below their own (a super admin may also add super admins). */
export const creatableRoles = (user: Pick<User, "role">): Role[] =>
  user.role === "super_admin" ? ROLES : ROLES.filter((r) => ROLE_RANK[r] < ROLE_RANK[user.role]);
