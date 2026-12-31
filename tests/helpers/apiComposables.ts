// Gedeelde opzet voor de tests van composables die met de API praten.
//
// Echt zijn Vue, Pinia en de composables zelf. Nep zijn de Nuxt-functies:
// - $fetch: onthoudt elk verzoek en antwoordt standaard { success: true, id: 1 };
// - useFetch: geeft vaste `data` en een `refresh` die alleen onthoudt dat hij
//   werd aangeroepen;
// - useRealtime: bewaart de luisteraar en de herverbindingshandler, zodat de
//   test berichten van andere clients en een herverbinding kan nabootsen.
import { afterEach, beforeEach, vi } from "vitest";
import { effectScope, ref, type EffectScope } from "vue";
import { vueGlobals } from "./vue";

export const context = {} as { scope: EffectScope };

export const data = ref<unknown[]>([]);
/** Verloop van het ophalen: "pending" of "success". */
export const status = ref("success");
export const refresh = vi.fn().mockResolvedValue(undefined);
export const fetch = vi.fn();
let receive: (message: { type: string; payload: unknown }) => void;
let reconnectHandler: () => void;

/** Na elke test op te heffen Pinia-stores. */
export const stores: Array<{ $dispose(): void }> = [];

/** Zet voor elke test in dit bestand de nep-API en de realtimeverbinding klaar. */
export function setupApiComposables() {
  beforeEach(() => {
    vueGlobals();
    context.scope = effectScope();
    vi.stubGlobal("useRealtime", () => ({
      subscribe: (listener: typeof receive) => {
        receive = listener;
        return vi.fn();
      },
      onReconnect: (handler: () => void) => {
        reconnectHandler = handler;
        return vi.fn();
      },
    }));
    vi.stubGlobal("useFetch", () => ({ data, refresh, status }));
    vi.stubGlobal("$fetch", fetch);
    fetch.mockReset().mockResolvedValue({ success: true, id: 1 });
    refresh.mockClear();
    data.value = [];
    status.value = "success";
  });
  afterEach(() => {
    stores.splice(0).forEach((store) => store.$dispose());
    context.scope.stop();
    vi.unstubAllGlobals();
  });
}

/** Url en opties van het laatste verzoek. */
export function lastRequest() {
  const [url, options] = fetch.mock.lastCall!;
  return { url, ...options };
}

/** Een bericht van de server dat een andere client iets heeft gewijzigd. */
export function changedByOtherClient(
  type: "tags-changed" | "categories-changed",
) {
  receive({ type, payload: {} });
}

/** De verbinding komt terug na een onderbreking. */
export function reconnect() {
  reconnectHandler();
}
