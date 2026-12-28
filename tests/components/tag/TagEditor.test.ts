// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { computed, defineComponent, onBeforeUnmount, ref, watch } from "vue";
import type { ComponentPublicInstance } from "vue";
import TagEditor from "../../../app/components/tag/TagEditor.vue";
import SlugInput from "~/components/SlugInput.vue";
import { uiStubs } from "../../helpers/ui";
import type { SanitizedHTML } from "~~/shared/types/SanitizedHTML";
import { SanitizedHTML as SanitizedHTMLFactory } from "~~/shared/types/SanitizedHTML";
import type { Tag } from "~~/shared/types/Tag";

interface TagEditorVM extends ComponentPublicInstance {
  isDialogOpen: boolean;
  form: {
    tag: string;
    label: string;
    description: SanitizedHTML;
    icon?: string;
  };
  valid: boolean;
  saving: boolean;
  isEditing: boolean;
  editingTagId: number | null;
  openCreateDialog: () => void;
  openEditDialog: (tag: Tag) => void;
  handleSave: () => Promise<void>;
  handleCancel: () => void;
  richTextEditorRef: { sanitize: () => void } | null;
}

// Mock composables before importing TagEditor
const mockCreate = vi.fn();
const mockUpdate = vi.fn();
const mockShowError = vi.fn();

vi.mock("#app", () => ({
  definePageMeta: vi.fn(),
}));

/** De enige tag die al bestaat. */
const existingTag: Tag = {
  id: 1,
  tag: "import-2026",
  label: "Import van november",
  description: null,
  icon: null,
};

describe("TagEditor.vue", () => {
  let wrapper: ReturnType<typeof mount>;

  beforeEach(() => {
    // Reset mocks
    mockCreate.mockClear();
    mockUpdate.mockClear();
    mockShowError.mockClear();

    // Make Vue composition API functions available globally
    vi.stubGlobal("ref", ref);
    vi.stubGlobal("watch", watch);
    vi.stubGlobal("computed", computed);
    vi.stubGlobal("onBeforeUnmount", onBeforeUnmount);

    // Mock composables used by TagEditor
    vi.stubGlobal("useTagsApi", () => ({
      create: mockCreate,
      update: mockUpdate,
      tags: [existingTag],
    }));

    vi.stubGlobal("useSnackbar", () => ({
      showError: mockShowError,
    }));

    vi.stubGlobal("sanitizeDescriptionOptions", () => ({}));

    wrapper = mount(TagEditor, {
      props: {
        open: false,
      },
      global: {
        stubs: {
          "v-dialog": true,
          "v-card": true,
          "v-card-title": true,
          "v-card-text": true,
          "v-card-actions": true,
          "v-form": true,
          "v-row": true,
          "v-col": true,
          "v-text-field": true,
          "v-btn": true,
          "v-spacer": true,
          AppIcon: true,
          RichTextEditor: true,
          IconSelector: true,
        },
        mocks: {
          $fetch: vi.fn(),
        },
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (wrapper) {
      wrapper.unmount();
    }
  });

  it("mounts successfully", () => {
    expect(wrapper.exists()).toBe(true);
  });

  it("initializes with closed dialog", () => {
    const vm = wrapper.vm as TagEditorVM;
    expect(vm.isDialogOpen).toBe(false);
  });

  it("opens create dialog with empty form", () => {
    const vm = wrapper.vm as TagEditorVM;
    vm.openCreateDialog();

    expect(vm.isDialogOpen).toBe(true);
    expect(vm.isEditing).toBe(false);
    expect(vm.form.label).toBe("");
    expect(vm.form.tag).toBe("");
    expect(vm.form.description).toBe("");
    expect(vm.form.icon).toBeUndefined();
  });

  it("opens edit dialog with tag data", () => {
    const testTag: Tag = {
      id: 1,
      tag: "test-tag",
      label: "Test Label",
      description: SanitizedHTMLFactory.from("<p>Test description</p>"),
      icon: "mdi-tag",
    };

    const vm = wrapper.vm as TagEditorVM;
    vm.openEditDialog(testTag);

    expect(vm.isDialogOpen).toBe(true);
    expect(vm.isEditing).toBe(true);
    expect(vm.editingTagId).toBe(1);
    expect(vm.form.tag).toBe("test-tag");
    expect(vm.form.label).toBe("Test Label");
    expect(vm.form.description).toBe("<p>Test description</p>");
    expect(vm.form.icon).toBe("mdi-tag");
  });

  it("handles tag with null label by using tag as fallback", () => {
    const testTag: Tag = {
      id: 1,
      tag: "fallback-tag",
      label: null,
      description: null,
      icon: null,
    };

    const vm = wrapper.vm as TagEditorVM;
    vm.openEditDialog(testTag);

    expect(vm.form.label).toBe("fallback-tag");
  });

  it("handles tag with null description by initializing as empty SanitizedHTML", () => {
    const testTag: Tag = {
      id: 1,
      tag: "test-tag",
      label: "Test",
      description: null,
      icon: null,
    };

    const vm = wrapper.vm as TagEditorVM;
    vm.openEditDialog(testTag);

    expect(vm.form.description).toBe("");
  });

  it("handles tag with null icon by leaving it undefined", () => {
    const testTag: Tag = {
      id: 1,
      tag: "test-tag",
      label: "Test",
      description: SanitizedHTMLFactory.from("<p>Desc</p>"),
      icon: null,
    };

    const vm = wrapper.vm as TagEditorVM;
    vm.openEditDialog(testTag);

    expect(vm.form.icon).toBeUndefined();
  });

  it("cancels edit and resets form", () => {
    const vm = wrapper.vm as TagEditorVM;
    vm.openCreateDialog();

    vm.form.label = "Test";
    vm.form.description = SanitizedHTMLFactory.from("<b>Test</b>");

    vm.handleCancel();

    expect(vm.isDialogOpen).toBe(false);
    expect(vm.form.label).toBe("");
    expect(vm.form.description).toBe("");
    expect(vm.isEditing).toBe(false);
    expect(vm.editingTagId).toBeNull();
  });

  it("emits saved event after successful save", async () => {
    mockCreate.mockResolvedValue({});

    const vm = wrapper.vm as TagEditorVM;
    vm.openCreateDialog();
    vm.form.label = "New Tag";
    vm.form.tag = "new-tag"; // Set explicitly
    vm.form.description = SanitizedHTMLFactory.from("<p>Description</p>");
    vm.form.icon = "mdi-tag";

    vm.richTextEditorRef = {
      sanitize: vi.fn(),
    };

    await vm.handleSave();
    await wrapper.vm.$nextTick();

    expect(wrapper.emitted("saved")).toBeTruthy();
  });

  it("trims and normalizes payload before saving", async () => {
    mockCreate.mockResolvedValue({});

    const vm = wrapper.vm as TagEditorVM;
    vm.openCreateDialog();

    vm.form.label = "  Spaces Label  ";
    vm.form.tag = "spaces-label"; // Set explicitly since watcher might not trigger
    vm.form.description = SanitizedHTMLFactory.from("  <b>Desc</b>  ");
    vm.form.icon = "  mdi-tag  ";

    vm.richTextEditorRef = {
      sanitize: vi.fn(),
    };

    await vm.handleSave();
    await wrapper.vm.$nextTick();

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        label: "Spaces Label",
        icon: "mdi-tag",
      }),
    );
  });

  it("handles save error gracefully", async () => {
    const mockError = new Error("API Error");
    mockCreate.mockRejectedValue(mockError);

    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    const vm = wrapper.vm as TagEditorVM;
    vm.openCreateDialog();
    vm.form.label = "Test";
    vm.form.tag = "test"; // Make sure tag is set so handleSave doesn't early return

    vm.richTextEditorRef = {
      sanitize: vi.fn(),
    };

    await vm.handleSave();
    await wrapper.vm.$nextTick();

    expect(mockShowError).toHaveBeenCalledWith(
      "Tag kon niet worden opgeslagen",
    );
    expect(vm.saving).toBe(false);

    consoleErrorSpy.mockRestore();
  });

  it("calls RichTextEditor sanitize method on save", async () => {
    mockCreate.mockResolvedValue({});

    const vm = wrapper.vm as TagEditorVM;
    vm.openCreateDialog();
    vm.form.label = "Test";

    const sanitizeSpy = vi.fn();
    vm.richTextEditorRef = {
      sanitize: sanitizeSpy,
    };

    await vm.handleSave();

    expect(sanitizeSpy).toHaveBeenCalled();
  });

  it("uses update instead of create when editing", async () => {
    mockUpdate.mockResolvedValue({});

    const testTag: Tag = {
      id: 42,
      tag: "test-tag",
      label: "Test Label",
      description: SanitizedHTMLFactory.from("<p>Test</p>"),
      icon: "mdi-tag",
    };

    const vm = wrapper.vm as TagEditorVM;
    vm.openEditDialog(testTag);
    vm.form.label = "Updated Label";

    vm.richTextEditorRef = {
      sanitize: vi.fn(),
    };

    await vm.handleSave();
    await wrapper.vm.$nextTick();

    expect(mockUpdate).toHaveBeenCalledWith(42, expect.any(Object));
  });

  it("sets saving flag during save operation", async () => {
    mockCreate.mockImplementation(
      () => new Promise((resolve) => setTimeout(resolve, 10)),
    );

    const vm = wrapper.vm as TagEditorVM;
    vm.openCreateDialog();
    vm.form.label = "Test";
    vm.form.tag = "test"; // Make sure tag is set so handleSave doesn't early return

    vm.richTextEditorRef = {
      sanitize: vi.fn(),
    };

    const savePromise = vm.handleSave();
    await wrapper.vm.$nextTick(); // Allow saving flag to be set

    expect(vm.saving).toBe(true);

    await savePromise;
    expect(vm.saving).toBe(false);
  });

  it("handles empty label by using tag as fallback in payload", async () => {
    mockCreate.mockResolvedValue({});

    const vm = wrapper.vm as TagEditorVM;
    vm.openCreateDialog();
    vm.form.label = "";
    vm.form.tag = "fallback-tag";

    vm.richTextEditorRef = {
      sanitize: vi.fn(),
    };

    await vm.handleSave();
    await wrapper.vm.$nextTick();

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        label: "fallback-tag",
      }),
    );
  });

  it("handles empty description by setting to null", async () => {
    mockCreate.mockResolvedValue({});

    const vm = wrapper.vm as TagEditorVM;
    vm.openCreateDialog();
    vm.form.label = "Test";
    vm.form.tag = "test"; // Make sure tag is set so handleSave doesn't early return
    vm.form.description = "" as SanitizedHTML;

    vm.richTextEditorRef = {
      sanitize: vi.fn(),
    };

    await vm.handleSave();
    await wrapper.vm.$nextTick();

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        description: null,
      }),
    );
  });

  // Hier met het echte slugveld en eenvoudige Vuetify-velden. De klok is nep:
  // het slugveld controleert pas als het label even niet verandert.
  describe("slug field", () => {
    const VALIDATE_DELAY_MS = 400;

    beforeEach(() => {
      vi.useFakeTimers();
      wrapper.unmount();
      wrapper = mount(TagEditor, {
        props: { open: false },
        global: {
          mocks: { requiredRule: () => true },
          stubs: {
            ...uiStubs,
            SlugInput,
            AppIcon: true,
            IconSelector: true,
            RichTextEditor: defineComponent({
              methods: { sanitize() {} },
              template: "<div />",
            }),
          },
        },
      });
    });

    afterEach(() => vi.useRealTimers());

    const labelInput = () => wrapper.findAll("input")[0]!;
    const slugInput = () =>
      wrapper.get<HTMLInputElement>('input[aria-label="Slug"]');
    const regenerate = () =>
      wrapper
        .get(
          'button[aria-label="Slug opnieuw genereren op basis van het label"]',
        )
        .trigger("click");

    async function openNew() {
      (wrapper.vm as TagEditorVM).openCreateDialog();
      await flushPromises();
    }
    async function openExisting() {
      (wrapper.vm as TagEditorVM).openEditDialog(existingTag);
      await flushPromises();
    }

    const saveButton = () =>
      wrapper.findAll("button").find((b) => b.text() === "Opslaan")!;

    it("follows the label of a new tag", async () => {
      await openNew();
      await labelInput().setValue("Druk");
      await vi.advanceTimersByTimeAsync(VALIDATE_DELAY_MS);
      await labelInput().setValue("Druk kruispunt");
      expect(slugInput().element.value).toBe("druk-kruispunt");
    });

    it("keeps the slug of an existing tag when its label changes", async () => {
      await openExisting();
      await labelInput().setValue("Import van december");
      expect(slugInput().element.value).toBe("import-2026");
    });

    it("follows the label again for the next new tag", async () => {
      await openNew();
      await slugInput().setValue("eigen-slug");
      await openNew();
      await labelInput().setValue("Druk kruispunt");
      expect(slugInput().element.value).toBe("druk-kruispunt");
    });

    it("stops following the label of a new tag once the slug is typed", async () => {
      await openNew();
      await labelInput().setValue("Druk kruispunt");
      await slugInput().setValue("kruispunt");
      await labelInput().setValue("Heel druk kruispunt");
      expect(slugInput().element.value).toBe("kruispunt");
    });

    it("normalizes a typed slug when leaving the field", async () => {
      await openNew();
      await slugInput().setValue("Druk Kruispunt");
      await slugInput().trigger("change");
      expect(slugInput().element.value).toBe("druk-kruispunt");
    });

    it("shows the slug as it is saved: at most 30 characters", async () => {
      await openNew();
      await labelInput().setValue("Gevaarlijke oversteek bij de Brink");
      expect(slugInput().element.value).toBe("gevaarlijke-oversteek-bij-de-b");
    });

    it("regenerates the slug of an existing tag on request", async () => {
      await openExisting();
      await regenerate();
      await vi.runAllTimersAsync();
      expect(slugInput().element.value).toBe("import-van-november");
    });

    it("reports a slug that is already taken before saving", async () => {
      await openNew();
      await labelInput().setValue("Import 2026");
      await vi.advanceTimersByTimeAsync(VALIDATE_DELAY_MS);
      expect(wrapper.get('[role="alert"]').text()).toBe(
        "Er bestaat al een tag met deze slug.",
      );
      expect(saveButton().attributes("disabled")).toBeDefined();
    });

    it("does not report the tag's own slug as taken", async () => {
      await openExisting();
      await slugInput().setValue("import-2026");
      await slugInput().trigger("change");
      await vi.runAllTimersAsync();
      expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    });

    it("requires a slug", async () => {
      await openExisting();
      await slugInput().setValue("!!!");
      await slugInput().trigger("change");
      expect(wrapper.get('[role="alert"]').text()).toBe("Slug is verplicht.");
      expect(saveButton().attributes("disabled")).toBeDefined();
    });
  });
});
