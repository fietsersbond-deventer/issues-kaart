// @vitest-environment jsdom
//
// Het menu van de beheerpagina.
// Opzet: helpers/appShell.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mount, type VueWrapper } from "@vue/test-utils";
import { ref } from "vue";
import AdminPage from "../../app/pages/admin.vue";
import { setupAppShell, stubs, mobile } from "../helpers/appShell";

setupAppShell();

let wrapper: VueWrapper;

function exists(selector: string) {
  return wrapper.find(selector).exists();
}

describe("beheerpagina", () => {
  function mountAdmin() {
    wrapper = mount(AdminPage, { global: { stubs } });
  }

  function hasLink(path: string) {
    return exists(`a[href="${path}"]`);
  }

  /** Of het menu is ingeklapt tot een rij iconen. */
  function isRail() {
    return wrapper.get("aside").attributes("rail") === "true";
  }

  /** Een gewone gebruiker die deze onderdelen mag gebruiken. */
  function mountForUser(available: string[]) {
    vi.stubGlobal("useRoles", () => ({
      isAdmin: ref(false),
      isSuperadmin: ref(false),
    }));
    vi.stubGlobal("useAdminSections", () => ({ available: ref(available) }));
    mountAdmin();
  }

  it.each([
    { path: "/admin/categories", title: "Categorieën" },
    { path: "/admin/tags", title: "Tags" },
    { path: "/admin/texts", title: "Teksten" },
    { path: "/admin/import", title: "Importeren" },
  ])(
    "toont de link naar $title als je dat mag gebruiken",
    ({ path, title }) => {
      mountForUser(["categories", "tags", "texts", "import"]);

      expect(wrapper.get(`a[href="${path}"]`).text()).toBe(title);
    },
  );

  it("toont geen link naar een onderdeel dat je niet mag gebruiken", () => {
    mountForUser(["categories"]);

    expect(hasLink("/admin/tags")).toBe(false);
  });

  it("toont een gewone gebruiker geen gebruikersbeheer", () => {
    mountForUser(["categories"]);

    expect(hasLink("/admin/users")).toBe(false);
  });

  it("toont een beheerder het gebruikersbeheer, maar niet de toegang", () => {
    vi.stubGlobal("useRoles", () => ({
      isAdmin: ref(true),
      isSuperadmin: ref(false),
    }));
    mountAdmin();

    expect(wrapper.get('a[href="/admin/users"]').text()).toBe("Gebruikers");
    expect(hasLink("/admin/access")).toBe(false);
  });

  it("toont een superadmin de toegang", () => {
    vi.stubGlobal("useRoles", () => ({
      isAdmin: ref(true),
      isSuperadmin: ref(true),
    }));
    mountAdmin();

    expect(wrapper.get('a[href="/admin/access"]').text()).toBe("Toegang");
  });

  describe("op desktop", () => {
    beforeEach(mountAdmin);

    it("toont het volledige menu", () => {
      expect(isRail()).toBe(false);
    });

    it("biedt geen knop om het menu uit te klappen", () => {
      expect(exists('[aria-label="Menu uitklappen"]')).toBe(false);
    });
  });

  describe("op mobiel", () => {
    beforeEach(() => {
      mobile.value = true;
      mountAdmin();
    });

    it("klapt het menu in tot een rij iconen", () => {
      expect(isRail()).toBe(true);
    });

    it("klapt het menu uit met de menuknop", async () => {
      await wrapper.get('[aria-label="Menu uitklappen"]').trigger("click");

      expect(isRail()).toBe(false);
    });

    it("klapt het menu weer in na het kiezen van een onderdeel", async () => {
      await wrapper.get('[aria-label="Menu uitklappen"]').trigger("click");

      await wrapper.get('a[href="/admin/tags"]').trigger("click");

      expect(isRail()).toBe(true);
    });
  });
});
