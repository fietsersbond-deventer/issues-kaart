// @vitest-environment jsdom
//
// Pagina's die alleen voor ingelogde gebruikers zijn.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { vueGlobals } from "../helpers/vue";

const loggedIn = ref(true);

beforeEach(() => {
  vueGlobals();
  vi.stubGlobal("useUserSession", () => ({ loggedIn }));
  vi.stubGlobal("navigateTo", vi.fn());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("paginabeveiliging", () => {
  async function runAuthMiddleware(meta: Record<string, unknown> = {}) {
    vi.stubGlobal("defineNuxtRouteMiddleware", (handler: unknown) => handler);
    const { default: middleware } = await import("../../app/middleware/auth");
    const run = middleware as unknown as (to: object) => unknown;
    return run({ fullPath: "/admin/users?page=2", meta });
  }

  it("laat een ingelogde gebruiker door", async () => {
    loggedIn.value = true;
    expect(await runAuthMiddleware()).toBeUndefined();
    expect(globalThis.navigateTo).not.toHaveBeenCalled();
  });

  it("stuurt een bezoeker naar het inlogscherm, dat daarna terugkeert", async () => {
    loggedIn.value = false;
    await runAuthMiddleware();
    expect(globalThis.navigateTo).toHaveBeenCalledWith({
      path: "/login",
      query: { redirect: "/admin/users?page=2" },
    });
  });

  it("stuurt een bezoeker naar de pagina die de pagina opgeeft", async () => {
    loggedIn.value = false;
    await runAuthMiddleware({ navigateUnauthenticatedTo: "/kaart" });
    expect(globalThis.navigateTo).toHaveBeenCalledWith("/kaart");
  });
});
