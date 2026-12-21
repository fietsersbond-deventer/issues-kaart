import { ROLES, type Role } from "~~/shared/utils/roles";

export interface RoleDefinition {
  name: Role;
  label: string;
  description: string;
}

// Record<Role, …>: typecheck faalt als een rol uit ROLES hier ontbreekt.
const roleInfo: Record<Role, Omit<RoleDefinition, "name">> = {
  admin: {
    label: "Administrator",
    description: "Full system access including user management",
  },
  user: {
    label: "User",
    description: "Standard user access",
  },
};

const roles: RoleDefinition[] = ROLES.map((name) => ({
  name,
  ...roleInfo[name],
}));

export function useRoles() {
  const { user } = useUserSession();

  const currentRole = computed<Role | null>(() => {
    return (user.value?.role as Role) || null;
  });

  const isAdmin = computed(() => currentRole.value === "admin");

  function hasRole(role: Role): boolean {
    return currentRole.value === role;
  }

  function getRoleInfo(role: Role): RoleDefinition | undefined {
    return roles.find((r) => r.name === role);
  }

  function getAllRoles(): RoleDefinition[] {
    return [...roles];
  }

  return {
    currentRole,
    isAdmin,
    hasRole,
    getRoleInfo,
    getAllRoles,
  };
}
