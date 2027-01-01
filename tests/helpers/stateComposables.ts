// Gedeelde opzet voor de tests van composables en stores met gedeelde state.
//
// Echt zijn Vue, Pinia, VueUse (session- en localStorage van jsdom) en de
// composables zelf. Gemockt zijn de Nuxt-functies:
// - useUserSession: een ingelogde beheerder (id 1, rol admin), per test aan te
//   passen;
// - useState: een gewone ref per sleutel (uit vueGlobals);
// - useRoute/useRouter: een reactieve route; `push` zet alleen de nieuwe query.
import { afterEach, beforeEach, vi } from "vitest";
import { effectScope, type EffectScope, nextTick, reactive, ref } from "vue";
import { vueGlobals, withSetup } from "./vue";

export const context = {} as { scope: EffectScope };

export const ADMIN = { id: 1, role: "admin" };
export const USER = { id: 2, role: "user" };
export const SUPERADMIN = { id: 3, role: "superadmin" };

export const auth = {
  token: ref("Bearer token"),
  loggedIn: ref(true),
  user: ref<{ id: number; role: string } | null>(ADMIN),
};

/** Opruimstappen na elke test: componenten unmounten, stores opheffen. */
export const cleanups: Array<() => void> = [];

/** Zet voor elke test in dit bestand een ingelogde beheerder klaar. */
export function setupStateComposables() {
  beforeEach(() => {
    vueGlobals();
    context.scope = effectScope();
    vi.stubGlobal("useUserSession", () => auth);
    auth.loggedIn.value = true;
    auth.user.value = ADMIN;
  });
  afterEach(() => {
    context.scope.stop();
    cleanups.splice(0).forEach((cleanup) => cleanup());
    vi.unstubAllGlobals();
  });
}

type Query = Record<string, unknown>;

/** Een reactieve route; router.push vervangt alleen de query. */
export function stubRoute(query: Query) {
  const route = reactive({ path: "/kaart", query });
  vi.stubGlobal("useRoute", () => route);
  vi.stubGlobal("useRouter", () => ({
    push: async ({ query }: { query: Query }) => {
      route.query = query;
    },
  }));
  return route;
}

/** Draait een composable in een gemount component, na `onMounted`. */
export async function mountComposable<T>(composable: () => T) {
  const { value, wrapper } = withSetup(composable);
  cleanups.push(() => wrapper.unmount());
  await nextTick();
  return { value, wrapper };
}
