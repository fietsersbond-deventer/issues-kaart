// @vitest-environment jsdom
//
// De navigatiebalk op desktop en mobiel.
// Opzet: helpers/appShell.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mount, flushPromises, type VueWrapper } from "@vue/test-utils";
import { defineComponent, ref } from "vue";
import NavBar from "../../app/components/NavBar.vue";
import { useFilterQuery } from "../../app/composables/useFilterQuery";
import { useListQuery } from "../../app/composables/useListQuery";
import {
  setupAppShell,
  stubs,
  ORGANIZATION,
  WEBSITE_URL,
  texts,
  mobile,
  signOut,
  logOut,
} from "../helpers/appShell";

setupAppShell();

let wrapper: VueWrapper;

function exists(selector: string) {
  return wrapper.find(selector).exists();
}

/** De knoppen en de online gebruikers in de navigatiebalk, op volgorde. */
function navBarOrder() {
  return wrapper
    .findAll("button, online-users-stub")
    .map((element) => element.attributes("aria-label") ?? "online gebruikers");
}

describe("navigatiebalk op desktop", () => {
  beforeEach(() => {
    vi.stubGlobal("useRoute", () => ({
      query: { cat: "1,2", tag: "bike", s: "crossing", page: "2" },
    }));
    vi.stubGlobal("useFilterQuery", useFilterQuery);
    vi.stubGlobal("useListQuery", useListQuery);
    // De laatste lijstweergave had dezelfde filters als de huidige URL.
    useListQuery().rememberListQuery({
      s: "old",
      page: "4",
      pageSize: "25",
      cat: "1,2",
      tag: "bike",
    });
    wrapper = mount(NavBar, {
      global: { stubs, directives: { tooltip: () => {} } },
    });
  });

  /** De `to` van de knoppen met een route-object: kaart en lijst. */
  function routeLinks() {
    return wrapper
      .findAllComponents({ name: "VBtn" })
      .map((button) => button.vm.$attrs.to)
      .filter((to) => typeof to === "object");
  }

  it("toont de koptekst van de afdeling", () => {
    expect(wrapper.text()).toContain(ORGANIZATION);
  });

  it("noemt de knop voor iets nieuws met het woord van de afdeling", () => {
    texts["issue.singular"] = "knelpunt";
    wrapper = mount(NavBar, {
      global: { stubs, directives: { tooltip: () => {} } },
    });

    expect(exists('button[aria-label="Nieuw knelpunt toevoegen"]')).toBe(true);
  });

  it("houdt in de kaartlink de categorie- en tagfilters vast", () => {
    expect(routeLinks()[0]).toEqual({
      path: "/kaart",
      query: { cat: "1,2", tag: "bike" },
    });
  });

  it("brengt met de lijstlink de laatste zoekopdracht, pagina en paginagrootte terug", () => {
    expect(routeLinks()[1]).toEqual({
      path: "/lijst",
      query: { s: "old", page: "4", pageSize: "25", cat: "1,2", tag: "bike" },
    });
  });

  it("toont de online gebruikers direct links van uitloggen", () => {
    expect(navBarOrder()).toEqual([
      "Ga naar kaart",
      "Ga naar lijst",
      "Nieuw onderwerp toevoegen",
      "Beheer",
      "online gebruikers",
      "Uitloggen",
    ]);
  });

  it("logt uit en blijft op de huidige pagina", async () => {
    await wrapper.get('button[aria-label="Uitloggen"]').trigger("click");
    await flushPromises();

    expect(signOut).toHaveBeenCalled();
    expect(globalThis.navigateTo).not.toHaveBeenCalled();
  });

  it.each([
    [
      "een beheerpagina",
      [{ meta: { middleware: ["auth", "admin"] } }, { meta: {} }],
    ],
    ["de afdrukpagina", [{ meta: { middleware: "auth" } }]],
  ])(
    "toont na uitloggen op %s het loginscherm met de pagina als redirect",
    async (_label, matched) => {
      vi.stubGlobal("useRoute", () => ({
        query: {},
        fullPath: "/admin/users?page=2",
        matched,
      }));
      wrapper = mount(NavBar, {
        global: { stubs, directives: { tooltip: () => {} } },
      });

      await wrapper.get('button[aria-label="Uitloggen"]').trigger("click");
      await flushPromises();

      expect(signOut).toHaveBeenCalled();
      expect(globalThis.navigateTo).toHaveBeenCalledWith({
        path: "/login",
        query: { redirect: "/admin/users?page=2" },
      });
    },
  );

  it("gaat na uitloggen naar de pagina die de beveiligde pagina opgeeft", async () => {
    vi.stubGlobal("useRoute", () => ({
      query: {},
      fullPath: "/kaart/new",
      meta: { navigateUnauthenticatedTo: "/kaart" },
      matched: [{ meta: {} }, { meta: { middleware: "auth" } }],
    }));
    wrapper = mount(NavBar, {
      global: { stubs, directives: { tooltip: () => {} } },
    });

    await wrapper.get('button[aria-label="Uitloggen"]').trigger("click");
    await flushPromises();

    expect(globalThis.navigateTo).toHaveBeenCalledWith("/kaart");
  });

  it("toont bezoekers een link naar de website van de afdeling", async () => {
    await logOut();

    expect(
      wrapper.get('button[aria-label="Afdeling"]').attributes("href"),
    ).toBe(WEBSITE_URL);
  });

  it("toont geen link naar beheer zonder beheeronderdelen", () => {
    vi.stubGlobal("useAdminSections", () => ({ hasAdminAccess: ref(false) }));
    wrapper = mount(NavBar, {
      global: { stubs, directives: { tooltip: () => {} } },
    });

    expect(exists('button[aria-label="Beheer"]')).toBe(false);
    expect(exists('button[aria-label="Uitloggen"]')).toBe(true);
  });

  it("toont bezoekers geen link naar beheer", async () => {
    await logOut();

    expect(exists('button[aria-label="Beheer"]')).toBe(false);
  });
});

describe("navigatiebalk op mobiel", () => {
  const VMenu = defineComponent({
    template: '<div><slot name="activator" :props="{}" /><slot /></div>',
  });

  beforeEach(() => {
    mobile.value = true;
    vi.stubGlobal("useFilterQuery", () => ({}));
    vi.stubGlobal("useListQuery", () => ({ listQuery: {} }));
    wrapper = mount(NavBar, {
      global: {
        stubs: { ...stubs, VMenu },
        directives: { tooltip: () => {} },
      },
    });
  });

  /** De teksten van de items in het menu "Meer" (het logo is ook een link). */
  function menuItems() {
    return wrapper.findAll("a:not(.logo)");
  }

  it("toont alleen kaart, lijst, nieuw onderwerp en het menu als knop", () => {
    const buttonLabels = wrapper
      .findAll("button")
      .map((button) => button.attributes("aria-label"));

    expect(buttonLabels).toEqual([
      "Ga naar kaart",
      "Ga naar lijst",
      "Nieuw onderwerp toevoegen",
      "Meer",
    ]);
  });

  it("toont de online gebruikers direct links van het menu", () => {
    expect(navBarOrder()).toEqual([
      "Ga naar kaart",
      "Ga naar lijst",
      "Nieuw onderwerp toevoegen",
      "online gebruikers",
      "Meer",
    ]);
  });

  it("toont maar één avatar van de online gebruikers", () => {
    expect(
      wrapper.findComponent({ name: "OnlineUsers" }).attributes("max-avatars"),
    ).toBe("1");
  });

  it("zet beheer en uitloggen in het menu", () => {
    expect(menuItems().map((item) => item.text())).toEqual([
      "Beheer",
      "Uitloggen",
    ]);
  });

  it("logt uit via het menu", async () => {
    await menuItems()[1]!.trigger("click");
    await flushPromises();

    expect(signOut).toHaveBeenCalled();
  });

  it("zet voor bezoekers afdeling, contact en inloggen in het menu", async () => {
    await logOut();

    expect(menuItems().map((item) => item.text())).toEqual([
      "Afdeling",
      "Contact",
      "Inloggen beheer",
    ]);
  });
});
