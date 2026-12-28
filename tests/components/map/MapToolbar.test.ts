// @vitest-environment jsdom
//
// MapToolbar: de werkbalk op de kaart. Vuetify is vervangen door stubs.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, type VueWrapper } from "@vue/test-utils";
import { ref, type Component } from "vue";
import mitt from "mitt";
import { vueGlobals } from "../../helpers/vue";
import { Slot, uiStubs } from "../../helpers/ui";
import Toolbar from "../../../app/components/map/MapToolbar.vue";
import type { NewIssue } from "../../../shared/types/Issue";
import type { MapEvents } from "../../../app/composables/useMapEventBus";

const stubs = {
  ...uiStubs,
  VIcon: true,
  VTooltip: Slot,
};

let bus: ReturnType<typeof mitt<MapEvents>>;

/** Het concept-onderwerp waarin AddFeature de getekende vorm zet. */
const draft = ref<NewIssue | null>(null);

const selectedId = ref<number | null>(null);
const editing = ref(true);
const wrappers: Array<{ unmount(): void }> = [];

/** Mount een component en ruim het na de test op. */
function mountComponent(
  component: Component,
  options: Parameters<typeof mount>[1] = {},
) {
  const wrapper = mount(component, {
    ...options,
    global: { stubs, ...options.global },
  }) as VueWrapper;
  wrappers.push(wrapper);
  return wrapper;
}

beforeEach(() => {
  vueGlobals();
  bus = mitt<MapEvents>();
  draft.value = { title: "Nieuw", description: "", tags: [] };
  selectedId.value = null;
  editing.value = true;
  vi.stubGlobal("useMapEventBus", () => ({ inject: () => bus }));
  vi.stubGlobal("storeToRefs", (store: unknown) => store);
  vi.stubGlobal("useSelectedIssue", () => ({ issue: draft, selectedId }));
  vi.stubGlobal("useIsEditing", () => ({ isEditing: editing }));
  vi.stubGlobal("confirm", vi.fn().mockReturnValue(true));
});

afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Werkbalk (Toolbar)", () => {
  // De werkbalk stuurt events naar AddFeature; de test vangt ze op.
  let wrapper: VueWrapper;
  let events: string[];

  async function clickTool(label: string) {
    await wrapper.get(`button[aria-label="${label}"]`).trigger("click");
  }

  /** Een geselecteerd onderwerp dat al een vorm heeft. */
  function selectIssueWithShape() {
    selectedId.value = 1;
    draft.value!.geometry = { type: "Point", coordinates: [6, 52] };
  }

  beforeEach(() => {
    events = [];
    bus.on("*", (type) => events.push(type));
    wrapper = mountComponent(Toolbar);
  });

  // Elk gereedschap wist eerst een eventuele vorige tekening.
  it.each([
    { label: "Teken punt", event: "startPoint" },
    { label: "Teken lijn", event: "startLine" },
    { label: "Teken vlak", event: "startPolygon" },
  ])("start met '$label' het event $event", async ({ label, event }) => {
    await clickTool(label);
    expect(events).toEqual(["clearFeature", event]);
  });

  it("stopt met tekenen bij een tweede klik op hetzelfde gereedschap", async () => {
    await clickTool("Teken punt");
    events.length = 0;
    await clickTool("Teken punt");
    expect(events).toEqual(["clearFeature"]);
  });

  it("houdt de bestaande vorm als de gebruiker het vervangen afbreekt", async () => {
    selectIssueWithShape();
    vi.mocked(globalThis.confirm).mockReturnValueOnce(false);
    await clickTool("Teken punt");
    expect(draft.value!.geometry).toEqual({
      type: "Point",
      coordinates: [6, 52],
    });
  });

  it("wist de bestaande vorm als de gebruiker het vervangen bevestigt", async () => {
    selectIssueWithShape();
    await clickTool("Teken punt");
    expect(draft.value!.geometry).toBeNull();
  });
});
