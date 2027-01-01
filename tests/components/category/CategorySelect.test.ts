// @vitest-environment jsdom
//
// CategorySelect: de keuzelijst voor de categorie van een onderwerp.
//
// Echt: CategorySelect en zijn slot-templates. Mocks: VSelect, VListItem en
// CategoryIndicator. De mock-VSelect vult beide slots met de eerste categorie en
// zet de gekozen categorie in `.selection` en de lijstregel in `.item`, zodat
// de test elk slot apart kan lezen. Een slotitem heeft de vorm van Vuetify 4:
// `item` is de categorie zelf, `internalItem.raw` ook.
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { mount, type VueWrapper } from "@vue/test-utils";
import CategorySelect from "../../../app/components/category/CategorySelect.vue";

vi.mock("vuetify/components/VSelect", () => ({ VSelect: { name: "VSelect" } }));

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

const category = {
  id: 1,
  name: "Fietspad",
  description: "Routes voor fietsers",
  color: "#123456",
  created_at: "2026-01-01",
};

// ---------------------------------------------------------------------------
// Mounten en hulpfuncties
// ---------------------------------------------------------------------------

const SelectStub = defineComponent({
  props: ["items", "modelValue"],
  template: `
    <div>
      <div class="selection">
        <slot name="selection" :item="items[0]" :internal-item="{ raw: items[0] }" />
      </div>
      <div class="item">
        <slot name="item" :item="items[0]" :internal-item="{ raw: items[0] }" :props="{}" />
      </div>
    </div>`,
});

let wrapper: VueWrapper;

function mountSelect(shownCategory = category) {
  wrapper = mount(CategorySelect, {
    props: { modelValue: category.id, categories: [shownCategory] },
    global: {
      stubs: {
        VSelect: SelectStub,
        VListItem: defineComponent({
          props: ["subtitle"],
          template:
            '<div><span class="subtitle">{{ subtitle }}</span><slot name="prepend" /></div>',
        }),
        CategoryIndicator: defineComponent({
          props: ["category"],
          template: '<span class="indicator">{{ category.name }}</span>',
        }),
      },
    },
  });
  return wrapper;
}

afterEach(() => wrapper.unmount());

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("categorieselectie", () => {
  it("toont de naam van de gekozen categorie", () => {
    mountSelect();

    expect(wrapper.get(".selection").text()).toContain(category.name);
  });

  it("toont de beschrijving als ondertitel in de lijst", () => {
    mountSelect();

    expect(wrapper.get(".item").text()).toContain(category.description);
  });

  it("toont de beschrijving zonder HTML-codes", () => {
    mountSelect({
      ...category,
      description: "<h2>Routes</h2><p>Fietsers &amp; voetgangers</p>",
    });

    expect(wrapper.get(".item .subtitle").text().replace(/\s+/g, " ")).toBe(
      "Routes Fietsers & voetgangers",
    );
  });

  it("toont de kleurindicator in de lijst", () => {
    mountSelect();

    expect(wrapper.get(".item .indicator").text()).toBe(category.name);
  });

  it("geeft de beschikbare categorieën door aan de keuzelijst", () => {
    mountSelect();

    expect(wrapper.getComponent(SelectStub).props("items")).toEqual([category]);
  });

  it("geeft de gekozen categorie door aan de keuzelijst", () => {
    mountSelect();

    expect(wrapper.getComponent(SelectStub).props("modelValue")).toBe(
      category.id,
    );
  });
});
