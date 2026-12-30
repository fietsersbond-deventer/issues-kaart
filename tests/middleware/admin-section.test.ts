// @vitest-environment jsdom
//
// Toegang tot beheeronderdelen (admin-section en admin-sections.global).
// Standaard is de gebruiker beheerder.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { vueGlobals } from "../helpers/vue";

beforeEach(() => {
  vueGlobals();
  vi.stubGlobal("useRoles", () => ({ isAdmin: ref(true) }));
  vi.stubGlobal("useAdminSections", () => ({
    available: ref(["categories", "tags", "texts", "import"]),
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("toegang tot beheeronderdelen", () => {
  async function middleware(name: "admin-section" | "admin-sections.global") {
    vi.stubGlobal("defineNuxtRouteMiddleware", (handler: unknown) => handler);
    const { default: handler } = await import(
      `../../app/middleware/${name}.ts`
    );
    return handler as (to: object) => unknown;
  }

  /** Een gewone gebruiker die deze onderdelen mag gebruiken. */
  async function runForUser(path: string, available: string[]) {
    vi.stubGlobal("useRoles", () => ({ isAdmin: ref(false) }));
    vi.stubGlobal("useAdminSections", () => ({ available: ref(available) }));
    return (await middleware("admin-section"))({ path });
  }

  it.each([
    { path: "/admin", open: ["tags", "texts"], to: "/admin/tags" },
    { path: "/admin/categories", open: ["tags"], to: "/admin/tags" },
    { path: "/admin/users", open: ["texts"], to: "/admin/texts" },
    { path: "/admin/tags", open: [], to: "/" },
  ])(
    "stuurt een gewone gebruiker van $path naar $to",
    async ({ path, open, to }) => {
      expect(await runForUser(path, open)).toBe(to);
    },
  );

  it("laat een gewone gebruiker een open onderdeel gebruiken", async () => {
    expect(await runForUser("/admin/tags", ["tags"])).toBeUndefined();
  });

  it("stuurt een admin van /admin naar categorieën en laat hem verder door", async () => {
    const run = await middleware("admin-section");

    expect(await run({ path: "/admin" })).toBe("/admin/categories");
    expect(await run({ path: "/admin/import" })).toBeUndefined();
  });

  it("haalt bij navigeren de beheeronderdelen op", async () => {
    const load = vi.fn();
    vi.stubGlobal("useAdminSections", () => ({ load }));

    await (
      await middleware("admin-sections.global")
    )({ path: "/kaart" });

    expect(load).toHaveBeenCalledOnce();
  });
});
