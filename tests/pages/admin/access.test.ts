// @vitest-environment jsdom
//
// Beheeronderdelen openstellen. Mocks: useAdminSections.
// Opzet: helpers/adminPages.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, flushPromises, type VueWrapper } from "@vue/test-utils";
import { defineComponent, ref } from "vue";
import { setupAdminPage, showError, stubs } from "../../helpers/adminPages";
import AccessPage from "../../../app/pages/admin/access/index.vue";

setupAdminPage();

let wrapper: VueWrapper;
afterEach(() => wrapper.unmount());

describe("toegang", () => {
  const VSwitch = defineComponent({
    name: "VSwitch",
    props: ["modelValue", "label", "disabled"],
    emits: ["update:modelValue"],
    template: "<label>{{ label }}</label>",
  });
  const openToUsers = ref(["categories", "tags", "texts"]);
  const setOpenToUsers = vi.fn();

  beforeEach(() => {
    openToUsers.value = ["categories", "tags", "texts"];
    setOpenToUsers.mockReset().mockResolvedValue(undefined);
    vi.stubGlobal("useAdminSections", () => ({ openToUsers, setOpenToUsers }));
    wrapper = mount(AccessPage, { global: { stubs: { ...stubs, VSwitch } } });
  });

  function toggle(title: string) {
    return wrapper
      .findAllComponents(VSwitch)
      .find((s) => s.props("label") === title)!;
  }

  it("toont per onderdeel of het open staat voor gebruikers", () => {
    expect(
      wrapper
        .findAllComponents(VSwitch)
        .map((s) => [s.props("label"), s.props("modelValue")]),
    ).toEqual([
      ["Categorieën", true],
      ["Tags", true],
      ["Teksten", true],
      ["Importeren", false],
    ]);
  });

  it("zet een onderdeel open voor gebruikers", async () => {
    toggle("Importeren").vm.$emit("update:modelValue", true);
    await flushPromises();

    expect(setOpenToUsers).toHaveBeenCalledWith([
      "categories",
      "tags",
      "texts",
      "import",
    ]);
  });

  it("zet een onderdeel dicht voor gebruikers", async () => {
    toggle("Tags").vm.$emit("update:modelValue", false);
    await flushPromises();

    expect(setOpenToUsers).toHaveBeenCalledWith(["categories", "texts"]);
  });

  it("zet de schakelaars uit zolang het opslaan loopt", async () => {
    let finishSaving!: () => void;
    setOpenToUsers.mockReturnValue(
      new Promise<void>((resolve) => (finishSaving = resolve)),
    );
    const disabled = () =>
      wrapper.findAllComponents(VSwitch).map((s) => s.props("disabled"));

    toggle("Tags").vm.$emit("update:modelValue", false);
    await flushPromises();
    expect(disabled()).toEqual([true, true, true, true]);

    finishSaving();
    await flushPromises();
    expect(disabled()).toEqual([false, false, false, false]);
  });

  it("meldt het als opslaan mislukt", async () => {
    setOpenToUsers.mockRejectedValue(new Error("403"));

    toggle("Tags").vm.$emit("update:modelValue", false);
    await flushPromises();

    expect(showError).toHaveBeenCalledWith(
      "Toegang kon niet worden opgeslagen",
    );
  });
});
