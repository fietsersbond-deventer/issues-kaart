// @vitest-environment jsdom
//
// Tagbeheer. Mocks: useTagsApi en TagEditor, die elders getest wordt.
// Opzet: helpers/adminPages.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, type VueWrapper } from "@vue/test-utils";
import { defineComponent, ref } from "vue";
import { setupAdminPage, stubs } from "../../helpers/adminPages";
import TagsPage from "../../../app/pages/admin/tags/index.vue";

setupAdminPage();

let wrapper: VueWrapper;
afterEach(() => wrapper.unmount());

const TagEditorStub = defineComponent({
  name: "TagEditor",
  props: ["open", "modelValue"],
  emits: ["update:open", "saved", "deleted"],
  template: "<div></div>",
  setup() {
    return { openCreateDialog: vi.fn(), openEditDialog: vi.fn() };
  },
  expose: ["openCreateDialog", "openEditDialog"],
});

const pageStubs = { ...stubs, TagEditor: TagEditorStub, TagLock: true };
const tags = ref<Record<string, unknown>[]>([]);

beforeEach(() => {
  vi.stubGlobal("useTagsApi", () => ({ tags }));
});

function button(text: string) {
  return wrapper.findAll("button").find((b) => b.text().trim() === text)!;
}

describe("tagbeheer", () => {
  beforeEach(() => {
    tags.value = [{ id: 1, tag: "bike", description: null, icon: null }];
    wrapper = mount(TagsPage, {
      global: { stubs: pageStubs, mocks: { requiredRule: () => true } },
    });
  });

  it("toont de tags uit de store in de tabel", () => {
    expect(wrapper.get("section").text()).toContain("bike");
  });

  it("opent de editor voor een nieuwe tag", async () => {
    await button("Nieuwe tag").trigger("click");

    expect(
      wrapper.getComponent(TagEditorStub).vm.openCreateDialog,
    ).toHaveBeenCalled();
  });
});
