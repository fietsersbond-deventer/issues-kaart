// @vitest-environment jsdom
//
// CategorySelect met de echte Vuetify-VSelect, om te controleren dat de
// slot-templates passen bij wat Vuetify werkelijk aan de slots meegeeft.
//
// Mocks: CategoryIndicator (toont alleen de naam, met class `.indicator`) en
// ResizeObserver, die jsdom niet kent en VSelect wel nodig heeft.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, flushPromises, type VueWrapper } from "@vue/test-utils";
import { defineComponent } from "vue";
import { createVuetify } from "vuetify";
import { VListItem } from "vuetify/components/VList";
import CategorySelect from "../../../app/components/category/CategorySelect.vue";

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

const cyclePath = {
  id: 1,
  name: "Fietspad",
  description: "Veilige routes",
  color: "#123456",
  created_at: "2026-01-01",
};
const parking = { ...cyclePath, id: 2, name: "Parkeren" };

// ---------------------------------------------------------------------------
// Mounten en hulpfuncties
// ---------------------------------------------------------------------------

let wrapper: VueWrapper;

async function mountSelect() {
  wrapper = mount(CategorySelect, {
    props: { modelValue: cyclePath.id, categories: [cyclePath] },
    global: {
      plugins: [createVuetify({ components: { VListItem } })],
      stubs: {
        CategoryIndicator: defineComponent({
          props: ["category"],
          template: '<span class="indicator">{{ category.name }}</span>',
        }),
      },
    },
  });
  await flushPromises();
}

/** De tekst die VSelect toont voor de gekozen categorie. */
function selectionText() {
  return wrapper.get(".v-select__selection").text();
}

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  wrapper.unmount();
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("categorieselectie met echte Vuetify", () => {
  it("toont de naam van de gekozen categorie", async () => {
    await mountSelect();

    expect(selectionText()).toContain(cyclePath.name);
  });

  it("toont de kleurindicator van de gekozen categorie", async () => {
    await mountSelect();

    expect(wrapper.get(".indicator").text()).toBe(cyclePath.name);
  });

  it("toont een andere categorie zodra die gekozen wordt", async () => {
    await mountSelect();

    await wrapper.setProps({
      categories: [cyclePath, parking],
      modelValue: parking.id,
    });
    await flushPromises();

    expect(selectionText()).toContain(parking.name);
  });
});
