// Gedeelde opzet voor de tests van de beheerpagina's.
//
// Mocks: Vuetify (eenvoudige stubs), de Nuxt-functies en useSnackbar. Elke test
// vult zelf aan wat zijn pagina verder nodig heeft.
import { afterEach, beforeEach, vi } from "vitest";

import { h, defineComponent, ref } from "vue";
import { Field, Slot, uiStubs } from "./ui";
import { vueGlobals } from "./vue";

/** VDataTable: één <section> per rij, met daarin alle `item.*`-slots. */
const DataTable = defineComponent({
  props: ["items"],
  setup(props, { slots }) {
    return () =>
      h(
        "div",
        (props.items ?? []).map((item: unknown) =>
          h(
            "section",
            Object.entries(slots)
              .filter(([name]) => name.startsWith("item."))
              .map(([, slot]) => slot?.({ item })),
          ),
        ),
      );
  },
});

/** Een onderdeel van de pagina dat elders getest wordt; toont alleen het aantal categorieën. */
export function childStub(name: string) {
  return defineComponent({
    name,
    props: [
      "modelValue",
      "entry",
      "category",
      "categories",
      "error",
      "usedIds",
      "user",
      "loading",
    ],
    emits: ["save", "saved", "submit", "cancel", "confirm", "edit", "delete"],
    template: "<div>{{ categories?.length }}</div>",
  });
}

export const stubs = {
  ...uiStubs,
  VDataTable: DataTable,
  VTable: Slot,
  VTextarea: Field,
  VChip: Slot,
  IconSelector: Field,
  AppIcon: true,
};

export const showError = vi.fn();

/** Zet voor elke test in dit bestand de Nuxt-functies en meldingen klaar. */
export function setupAdminPage() {
  beforeEach(() => {
    vueGlobals();
    vi.clearAllMocks();
    showError.mockReset();
    vi.stubGlobal("useTitle", vi.fn());
    vi.stubGlobal("definePageMeta", vi.fn());
    vi.stubGlobal("useRoles", () => ({ isAdmin: ref(true) }));
    vi.stubGlobal("requiredRule", (x: string) => !!x);
    vi.stubGlobal("storeToRefs", (x: unknown) => x);
    vi.stubGlobal("useSnackbar", () => ({ showError, showSuccess: vi.fn() }));
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
}
