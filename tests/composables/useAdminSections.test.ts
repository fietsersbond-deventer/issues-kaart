// @vitest-environment jsdom
//
// Welke beheeronderdelen een gebruiker mag gebruiken.
// Opzet: helpers/apiComposables.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { computed, ref } from "vue";
import { useAdminSections } from "../../app/composables/useAdminSections";
import {
  setupApiComposables,
  fetch,
  lastRequest,
} from "../helpers/apiComposables";

setupApiComposables();

describe("toegang tot beheer", () => {
  const user = ref<{ id: number } | null>({ id: 3 });
  const loggedIn = computed(() => user.value !== null);
  const requestFetch = vi.fn();

  beforeEach(() => {
    user.value = { id: 3 };
    requestFetch.mockReset().mockResolvedValue(["tags", "texts"]);
    vi.stubGlobal("useUserSession", () => ({ user, loggedIn }));
    vi.stubGlobal("useRequestFetch", () => requestFetch);
    vi.stubGlobal("useRoles", () => ({ isAdmin: ref(false) }));
  });

  function asAdmin() {
    vi.stubGlobal("useRoles", () => ({ isAdmin: ref(true) }));
  }

  it("geeft een gewone gebruiker de onderdelen die open staan", async () => {
    const sections = useAdminSections();
    await sections.load();

    expect(sections.available.value).toEqual(["tags", "texts"]);
    expect(sections.hasAdminAccess.value).toBe(true);
  });

  it("geeft een gewone gebruiker zonder open onderdelen geen toegang", async () => {
    requestFetch.mockResolvedValue([]);
    const sections = useAdminSections();
    await sections.load();

    expect(sections.hasAdminAccess.value).toBe(false);
  });

  it("geeft een admin alle onderdelen", () => {
    asAdmin();

    expect(useAdminSections().available.value).toEqual([
      "categories",
      "tags",
      "texts",
      "import",
    ]);
  });

  it("haalt de onderdelen één keer op per gebruiker", async () => {
    await useAdminSections().load();
    await useAdminSections().load();

    expect(requestFetch).toHaveBeenCalledOnce();
  });

  it("haalt de onderdelen opnieuw op voor een andere gebruiker", async () => {
    await useAdminSections().load();
    user.value = { id: 4 };

    await useAdminSections().load();

    expect(requestFetch).toHaveBeenCalledTimes(2);
  });

  it("geeft geen toegang en probeert het later opnieuw als ophalen mislukt", async () => {
    requestFetch.mockRejectedValueOnce(new Error("offline"));
    const sections = useAdminSections();

    await sections.load();
    expect(sections.hasAdminAccess.value).toBe(false);

    await sections.load();
    expect(sections.hasAdminAccess.value).toBe(true);
  });

  it("haalt niets op zonder ingelogde gebruiker", async () => {
    user.value = null;

    await useAdminSections().load();

    expect(requestFetch).not.toHaveBeenCalled();
    expect(useAdminSections().hasAdminAccess.value).toBe(false);
  });

  it("slaat de open onderdelen op en neemt het antwoord over", async () => {
    asAdmin();
    fetch.mockResolvedValue(["import"]);
    const sections = useAdminSections();

    await sections.setOpenToUsers(["import"]);

    expect(lastRequest()).toMatchObject({
      url: "/api/admin/sections",
      method: "PUT",
      body: { openToUsers: ["import"] },
    });
    expect(sections.openToUsers.value).toEqual(["import"]);
  });
});
