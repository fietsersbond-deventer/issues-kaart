// @vitest-environment jsdom
//
// TagSelect kiest tags uit een combobox. Echt is de component; nep zijn de tagstore
// (twee tags, waarvan één zonder label), de toegang tot beheer (standaard met
// Tags), VCombobox (vult het chip-slot met de nieuw getypte tag "new" en het
// item-slot met de eerste suggestie), VAutocomplete en Tag (toont het label).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, ref } from "vue";
import { mount, flushPromises, type VueWrapper } from "@vue/test-utils";
import { vueGlobals } from "../../helpers/vue";
import TagSelect from "../../../app/components/tag/TagSelect.vue";

let wrapper: VueWrapper;

beforeEach(() => {
  vueGlobals();
});

afterEach(() => {
  wrapper.unmount();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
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

  function mountTagSelect(props: { existingOnly?: boolean } = {}) {
    wrapper = mount(TagSelect, {
      props: { modelValue: [], ...props },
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
      available: ref(["categories", "tags"]),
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

  it("laat met existingOnly alleen bestaande tags kiezen, ook met rechten op tags", () => {
    mountTagSelect({ existingOnly: true });

    expect(wrapper.findComponent(ComboboxStub).exists()).toBe(false);
    expect(wrapper.findComponent(AutocompleteStub).exists()).toBe(true);
  });

  it("laat zonder rechten op tags alleen bestaande tags kiezen", () => {
    vi.stubGlobal("useAdminSections", () => ({
      available: ref(["categories"]),
    }));
    mountTagSelect();

    expect(wrapper.findComponent(ComboboxStub).exists()).toBe(false);
    expect(wrapper.getComponent(AutocompleteStub).props("items")).toEqual([
      { title: "Bicycle", value: "bike" },
      { title: "safe", value: "safe" },
    ]);
  });
});
