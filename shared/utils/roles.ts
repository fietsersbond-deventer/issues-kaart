export const ROLES = ["superadmin", "admin", "user"] as const;
export type Role = (typeof ROLES)[number];

export function isRole(value: unknown): value is Role {
  return ROLES.includes(value as Role);
}

/** Een superadmin mag alles wat een admin mag. */
export function hasAdminRights(role: unknown): boolean {
  return role === "admin" || role === "superadmin";
}
