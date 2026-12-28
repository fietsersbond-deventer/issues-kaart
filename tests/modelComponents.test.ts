// @vitest-environment jsdom
//
// Twee componenten met een v-model: SizeCalculator (meet zijn container) en
// TagSelect (kiest tags uit een combobox).
//
// SizeCalculator: echt is de component met zijn debounce van 100 ms; nep zijn
// ResizeObserver (de test roept de callback zelf aan) en de gemeten grootte
// van elementen (getBoundingClientRect).
// TagSelect: echt is de component; nep zijn de tagstore (twee tags, waarvan
// één zonder label), de toegang tot beheer (standaard met Tags), VCombobox
// (vult het chip-slot met de nieuw getypte tag "new" en het item-slot met de
// eerste suggestie), VAutocomplete en Tag (toont het label).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, ref } from "vue";
import { mount, flushPromises, type VueWrapper } from "@vue/test-utils";
import { vueGlobals } from "./helpers/vue";
import SizeCalculator from "../app/components/SizeCalculator.vue";
import TagSelect from "../app/components/tag/TagSelect.vue";

// ---------------------------------------------------------------------------
// Mounten en hulpfuncties
// ---------------------------------------------------------------------------

/** SizeCalculator wacht zo lang na de laatste wijziging voordat hij meet. */
const DEBOUNCE_MS = 100;

let wrapper: VueWrapper;

beforeEach(() => {
  vueGlobals();
});

afterEach(() => {
  wrapper.unmount();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("SizeCalculator", () => {
  const observe = vi.fn();
  const disconnect = vi.fn();
  let notifyResize: () => void;

  /** Laat elk element deze afmetingen hebben. */
  function setContainerSize(width: number, height: number) {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      width,
      height,
    } as DOMRect);
  }

  /** De laatst gemelde afmetingen. */
  function reportedSize() {
    return wrapper.emitted("update:modelValue")?.at(-1)?.[0];
  }

  async function waitForDebounce() {
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS + 1);
  }

  beforeEach(() => {
    vi.useFakeTimers();
    observe.mockClear();
    disconnect.mockClear();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          notifyResize = callback;
        }
        observe = observe;
        disconnect = disconnect;
      },
    );
    setContainerSize(200.6, 99.4);
    wrapper = mount(SizeCalculator, {
      props: { modelValue: { width: 0, height: 0 } },
      slots: { default: "Content" },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("meldt pas na de debounce een grootte", async () => {
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS - 1);

    expect(reportedSize()).toBeUndefined();
  });

  it("meldt na het mounten de afgeronde grootte van de container", async () => {
    await waitForDebounce();

    expect(reportedSize()).toEqual({ width: 201, height: 99 });
  });

  it("meldt de nieuwe grootte als de container van grootte verandert", async () => {
    await waitForDebounce();
    setContainerSize(300.2, 150.8);

    notifyResize();
    await waitForDebounce();

    expect(reportedSize()).toEqual({ width: 300, height: 151 });
  });

  it("observeert de eigen container", () => {
    expect(observe).toHaveBeenCalledExactlyOnceWith(wrapper.element);
  });

  it("stopt met observeren na unmount", () => {
    wrapper.unmount();

    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});

describe("TagSelect", () => {
  const ComboboxStub = defineComponent({
    name: "ComboBoundary",
    props: ["items", "modelValue"],
    emits: ["update:modelValue"],
    template: `
      <div>
        <div class="chip"><slot name="chip" item="new" :props="{}" /></div>
        <div class="item"><slot name="item" :item="items[0]" :props="{}" /></div>
      </div>`,
  });

  const AutocompleteStub = defineComponent({
    name: "AutocompleteBoundary",
    props: ["items", "modelValue"],
    template: "<div />",
  });

  function mountTagSelect() {
    wrapper = mount(TagSelect, {
      props: { modelValue: [] },
      global: {
        stubs: {
          VCombobox: ComboboxStub,
          VAutocomplete: AutocompleteStub,
          VListItem: defineComponent({
            template: '<div><slot name="title" /></div>',
          }),
          Tag: defineComponent({
            props: ["tag"],
            template: "<span>{{ tag.label }}</span>",
          }),
        },
      },
    });
  }

  beforeEach(() => {
    vi.stubGlobal("useAdminSections", () => ({
      available: ref(["legends", "tags"]),
    }));
    vi.stubGlobal("useTagsApi", () => ({
      tags: ref([
        { tag: "bike", label: "Bicycle" },
        { tag: "safe", label: null },
      ]),
      getTag: (tag: string) => ({ tag, label: tag }),
    }));
    mountTagSelect();
  });

  it("biedt alle tags als suggestie aan, met de tag als titel als er geen label is", () => {
    expect(wrapper.getComponent(ComboboxStub).props("items")).toEqual([
      { title: "Bicycle", value: "bike" },
      { title: "safe", value: "safe" },
    ]);
  });

  it("toont een nieuw getypte tag als chip", () => {
    expect(wrapper.get(".chip").text()).toBe("new");
  });

  it("toont een suggestie via de tag uit de store", () => {
    expect(wrapper.get(".item").text()).toBe("bike");
  });

  it("geeft de gekozen tags door aan het model", async () => {
    wrapper.getComponent(ComboboxStub).vm.$emit("update:modelValue", ["bike"]);
    await flushPromises();

    expect(wrapper.emitted("update:modelValue")?.at(-1)).toEqual([["bike"]]);
  });

  it("laat zonder rechten op tags alleen bestaande tags kiezen", () => {
    vi.stubGlobal("useAdminSections", () => ({ available: ref(["legends"]) }));
    mountTagSelect();

    expect(wrapper.findComponent(ComboboxStub).exists()).toBe(false);
    expect(wrapper.getComponent(AutocompleteStub).props("items")).toEqual([
      { title: "Bicycle", value: "bike" },
      { title: "safe", value: "safe" },
    ]);
  });
});
