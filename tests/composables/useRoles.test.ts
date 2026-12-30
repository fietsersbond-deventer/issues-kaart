// @vitest-environment jsdom
//
// Rollen van de ingelogde gebruiker.
// Opzet: helpers/stateComposables.
import { describe, expect, it } from "vitest";
import { useRoles } from "../../app/composables/useRoles";
import {
  setupStateComposables,
  ADMIN,
  USER,
  SUPERADMIN,
  auth,
} from "../helpers/stateComposables";

setupStateComposables();

describe("rollen", () => {
  it("herkent een ingelogde beheerder", () => {
    const roles = useRoles();
    expect(roles.isAdmin.value).toBe(true);
    expect(roles.hasRole("admin")).toBe(true);
  });

  it("volgt de ingelogde gebruiker: een gewone gebruiker is geen beheerder", () => {
    const roles = useRoles();
    auth.user.value = USER;
    expect(roles.isAdmin.value).toBe(false);
    expect(roles.hasRole("admin")).toBe(false);
  });

  it("herkent een superadmin, die ook beheerder is", () => {
    const roles = useRoles();
    auth.user.value = SUPERADMIN;
    expect(roles.isAdmin.value).toBe(true);
    expect(roles.isSuperadmin.value).toBe(true);
  });

  it("ziet een admin niet als superadmin", () => {
    expect(useRoles().isSuperadmin.value).toBe(false);
  });

  it.each([
    { user: ADMIN, roles: ["admin", "user"] },
    { user: SUPERADMIN, roles: ["superadmin", "admin", "user"] },
  ])("laat een $user.role de rollen $roles toekennen", ({ user, roles }) => {
    auth.user.value = user;
    expect(
      useRoles()
        .getAssignableRoles()
        .map((role) => role.name),
    ).toEqual(roles);
  });

  it("heeft geen rol zonder ingelogde gebruiker", () => {
    auth.user.value = null;
    expect(useRoles().currentRole.value).toBeNull();
  });

  it("geeft de gegevens van een rol", () => {
    expect(useRoles().getRoleInfo("user")).toMatchObject({ name: "user" });
  });

  it("de rollenlijst kan niet van buitenaf worden gewijzigd", () => {
    const roles = useRoles();
    roles.getAssignableRoles().pop();
    expect(roles.getAssignableRoles()).toHaveLength(2);
  });
});
