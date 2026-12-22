import { hasAdminRights, ROLES, type Role } from "~~/shared/utils/roles";

export interface RoleDefinition {
  name: Role;
  label: string;
}

// Record<Role, …>: typecheck faalt als een rol uit ROLES hier ontbreekt.
const roleLabels: Record<Role, string> = {
  superadmin: "Superadmin",
  admin: "Beheerder",
  user: "Gebruiker",
};

const roles: RoleDefinition[] = ROLES.map((name) => ({
  name,
  label: roleLabels[name],
}));

export function useRoles() {
  const { user } = useUserSession();

  const currentRole = computed<Role | null>(() => {
    return (user.value?.role as Role) || null;
  });

  const isAdmin = computed(() => hasAdminRights(currentRole.value));
  const isSuperadmin = computed(() => currentRole.value === "superadmin");

  function hasRole(role: Role): boolean {
    return currentRole.value === role;
  }

  function getRoleInfo(role: Role): RoleDefinition | undefined {
    return roles.find((r) => r.name === role);
  }

  /** Alleen een superadmin kan iemand superadmin maken. */
  function getAssignableRoles(): RoleDefinition[] {
    return roles.filter(
      (role) => isSuperadmin.value || role.name !== "superadmin",
    );
  }

  return {
    currentRole,
    isAdmin,
    isSuperadmin,
    hasRole,
    getRoleInfo,
    getAssignableRoles,
  };
}
