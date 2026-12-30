// @vitest-environment jsdom
//
// Beheerpagina's: tags, categorieën, gebruikers, teksten, toegang en de
// importwizard.
//
// Echt: de pagina's, en bij de importwizard ook de vier stapcomponenten,
// readImportFile, useImportImages en useImportMappings, bij gebruikers useRoles
// en de dialogen, en bij teksten formatDbTimestamp. Nep: Vuetify (eenvoudige stubs), de
// stores en API's (useTagsApi, useCategories, useUsersApi, useAdminTexts,
// useImportApi, useAdminSections; create/update/remove zijn gedeelde mocks) en de
// onderdelen van een pagina die elders getest worden (UserForm, de
// categorietabel en -vensters, TextEditorDialog en TagEditor). Die nep-
// onderdelen tonen niets behalve, voor de categorietabel, het aantal
// categorieën dat ze krijgen; de test stuurt hun events zelf.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, flushPromises, type VueWrapper } from "@vue/test-utils";
import { defineComponent, h, ref, shallowRef } from "vue";
import { vueGlobals } from "./helpers/vue";
import { Field, Slot, uiStubs } from "./helpers/ui";
import TagsPage from "../app/pages/admin/tags/index.vue";
import CategoriesPage from "../app/pages/admin/categories/index.vue";
import UsersPage from "../app/pages/admin/users/index.vue";
import UserEditDialog from "../app/components/user/UserEditDialog.vue";
import UserDeleteDialog from "../app/components/user/UserDeleteDialog.vue";
import UserNewLinkDialog from "../app/components/user/UserNewLinkDialog.vue";
import UserResetLinkDialog from "../app/components/user/UserResetLinkDialog.vue";
import TextsPage from "../app/pages/admin/texts/index.vue";
import ImportPage from "../app/pages/admin/import/index.vue";
import AccessPage from "../app/pages/admin/access/index.vue";
import ImportSourceStep from "../app/components/import/ImportSourceStep.vue";
import ImportSettingsStep from "../app/components/import/ImportSettingsStep.vue";
import ImportCategoryStep from "../app/components/import/ImportCategoryStep.vue";
import ImportConfirmStep from "../app/components/import/ImportConfirmStep.vue";
import ImportTagTable from "../app/components/import/ImportTagTable.vue";
import ImportValueLabel from "../app/components/import/ImportValueLabel.vue";
import CategoryColorPicker from "../app/components/category/CategoryColorPicker.vue";
import { readImportFile } from "../app/utils/readImportFile";
import { useImportImages } from "../app/composables/useImportImages";
import { useImportMappings } from "../app/composables/useImportMappings";
import { useRoles } from "../app/composables/useRoles";
import { formatDbTimestamp } from "../app/utils/formatDbTimestamp";

// ---------------------------------------------------------------------------
// Nep-onderdelen
// ---------------------------------------------------------------------------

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
function childStub(name: string) {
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
const UserFormStub = childStub("UserForm");
const CategoryTableStub = childStub("CategoryTable");
const CategoryDialogStub = childStub("CategoryDialog");
const CategoryDeleteDialogStub = childStub("CategoryDeleteDialog");
const TextEditorStub = childStub("TextEditorDialog");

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

const stubs = {
  ...uiStubs,
  VDataTable: DataTable,
  VTable: Slot,
  VTextarea: Field,
  VChip: Slot,
  IconSelector: Field,
  AppIcon: true,
  UserForm: UserFormStub,
  UserEditDialog,
  UserDeleteDialog,
  UserNewLinkDialog,
  UserResetLinkDialog,
  CategoryTable: CategoryTableStub,
  CategoryDialog: CategoryDialogStub,
  CategoryDeleteDialog: CategoryDeleteDialogStub,
  TextEditorDialog: TextEditorStub,
  TagEditor: TagEditorStub,
};

// ---------------------------------------------------------------------------
// Mounten en hulpfuncties
// ---------------------------------------------------------------------------

const create = vi.fn();
const showError = vi.fn();
const createResetLink = vi.fn();
const update = vi.fn();
const remove = vi.fn();
const tags = ref<Record<string, unknown>[]>([]);
const categories = shallowRef<Record<string, unknown>[]>([]);
const users = ref<Record<string, unknown>[]>([]);

let wrapper: VueWrapper;

function button(text: string) {
  return wrapper.findAll("button").find((b) => b.text().trim() === text)!;
}

beforeEach(() => {
  vueGlobals();
  vi.clearAllMocks();
  create.mockReset();
  showError.mockReset();
  createResetLink.mockReset();
  update.mockReset();
  remove.mockReset();
  tags.value = [];
  categories.value = [];
  users.value = [];
  vi.stubGlobal("useTitle", vi.fn());
  vi.stubGlobal("definePageMeta", vi.fn());
  vi.stubGlobal("useRoles", () => ({ isAdmin: ref(true) }));
  vi.stubGlobal("requiredRule", (x: string) => !!x);
  vi.stubGlobal("storeToRefs", (x: unknown) => x);
  vi.stubGlobal("useTagsApi", () => ({
    tags,
    create,
    update,
    remove,
    refreshTags: vi.fn(),
  }));
  vi.stubGlobal("useCategories", () => ({
    categories,
    create,
    update,
    remove,
    getUsedIds: async () => [],
  }));
  vi.stubGlobal("useUsersApi", () => ({
    create,
    createResetLink,
    update,
    remove,
  }));
  vi.stubGlobal("useRuntimeConfig", () => ({
    public: { appUrl: "https://example.test" },
  }));
  vi.stubGlobal("useSnackbar", () => ({
    showError,
    showSuccess: vi.fn(),
  }));
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  wrapper.unmount();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("tagbeheer", () => {
  beforeEach(() => {
    tags.value = [{ id: 1, tag: "bike", description: null, icon: null }];
    wrapper = mount(TagsPage, {
      global: { stubs, mocks: { requiredRule: () => true } },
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

describe("categoriebeheer", () => {
  const routes = { id: 1, name: "Routes" };
  const newCategory = { id: 2, name: "New" };

  beforeEach(async () => {
    categories.value = [routes, newCategory];
    wrapper = mount(CategoriesPage, { global: { stubs } });
    await flushPromises();
  });

  async function emitFrom(
    stub: ReturnType<typeof childStub>,
    event: string,
    ...args: unknown[]
  ) {
    wrapper.getComponent(stub).vm.$emit(event, ...args);
    await flushPromises();
  }

  it("maakt een nieuwe categorie aan met de gegevens uit het venster", async () => {
    const data = { name: "Other", color: "#fff", description: "" };

    await emitFrom(CategoryDialogStub, "save", data);

    expect(create).toHaveBeenCalledWith(data);
  });

  it("geeft de bijgewerkte lijst uit de store door aan de tabel", async () => {
    // De store ververst zijn lijst na het aanmaken.
    create.mockImplementationOnce(async () => {
      categories.value = [...categories.value, { id: 3, name: "Other" }];
    });

    await emitFrom(CategoryDialogStub, "save", { name: "Other" });

    expect(wrapper.getComponent(CategoryTableStub).text()).toBe("3");
  });

  it("slaat een bewerkte categorie op onder haar id", async () => {
    const changes = {
      name: "Changed",
      icon: "mdi-bike",
      icon_data_url: "data:x",
    };
    await emitFrom(CategoryTableStub, "edit", routes);

    await emitFrom(CategoryDialogStub, "save", changes);

    expect(update).toHaveBeenCalledWith(routes.id, changes);
  });

  it("wist het icoon met null als het in het venster is weggehaald", async () => {
    await emitFrom(CategoryTableStub, "edit", routes);

    await emitFrom(CategoryDialogStub, "save", {
      name: "Routes",
      icon: undefined,
      icon_data_url: undefined,
    });

    expect(update).toHaveBeenCalledWith(routes.id, {
      name: "Routes",
      icon: null,
      icon_data_url: null,
    });
  });

  describe("verwijderen", () => {
    beforeEach(() => emitFrom(CategoryTableStub, "delete", routes));

    it("toont de foutmelding van de server als verwijderen geweigerd wordt", async () => {
      remove.mockRejectedValueOnce({ data: { message: "In use" } });

      await emitFrom(CategoryDeleteDialogStub, "confirm");

      expect(
        wrapper.getComponent(CategoryDeleteDialogStub).props("error"),
      ).toBe("In use");
    });

    it("houdt een geweigerde categorie in de lijst", async () => {
      remove.mockRejectedValueOnce({ data: { message: "In use" } });

      await emitFrom(CategoryDeleteDialogStub, "confirm");

      expect(categories.value).toEqual([routes, newCategory]);
    });

    it("haalt een verwijderde categorie uit de lijst", async () => {
      remove.mockResolvedValueOnce({ success: true });

      await emitFrom(CategoryDeleteDialogStub, "confirm");

      expect(categories.value).toEqual([newCategory]);
    });
  });
});

describe("gebruikersbeheer", () => {
  const user = {
    id: 1,
    username: "user@example.test",
    name: "User",
    role: "user",
    reset_link_expires_at: "2099-01-01T00:00:00Z",
  };
  const RESET_LINK = "https://example.test/reset-password/abc";
  const clipboard = { writeText: vi.fn() };
  const refreshUsers = vi.fn();

  /** De ingelogde admin; standaard een ander account dan `user`. */
  const currentUser = ref<{ id: number | string; role: string }>({
    id: 99,
    role: "admin",
  });

  beforeEach(() => {
    users.value = [user];
    currentUser.value = { id: 99, role: "admin" };
    vi.stubGlobal("useUserSession", () => ({ user: currentUser }));
    vi.stubGlobal("useRoles", useRoles);
    refreshUsers.mockReset();
    vi.stubGlobal("useFetch", () => ({ data: users, refresh: refreshUsers }));
    clipboard.writeText.mockReset().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: clipboard,
    });
    wrapper = mount(UsersPage, { global: { stubs } });
  });

  /** Het formulier in het venster voor een nieuwe gebruiker (zonder `user`). */
  function newUserForm() {
    return wrapper
      .findAllComponents(UserFormStub)
      .find((form) => form.props("user") === undefined)!;
  }

  async function submitNewUser() {
    await button("Nieuwe gebruiker").trigger("click");
    newUserForm().vm.$emit("submit", {
      username: "new",
      name: null,
      role: "user",
    });
    await flushPromises();
  }

  async function copyLink() {
    await button("Kopieer link").trigger("click");
    await flushPromises();
  }

  it("maakt een nieuwe gebruiker aan zonder wachtwoord", async () => {
    create.mockResolvedValue({
      ...user,
      resetLink: RESET_LINK,
      mailSent: true,
    });

    await submitNewUser();

    expect(create).toHaveBeenCalledWith({
      username: "new",
      name: null,
      role: "user",
    });
  });

  it("toont na het aanmaken de link om te kopiëren", async () => {
    create.mockResolvedValue({
      ...user,
      resetLink: RESET_LINK,
      mailSent: true,
    });
    await submitNewUser();

    await copyLink();

    expect(clipboard.writeText).toHaveBeenCalledWith(RESET_LINK);
  });

  it("meldt als de mail met de link niet verstuurd kon worden", async () => {
    create.mockResolvedValue({
      ...user,
      resetLink: RESET_LINK,
      mailSent: false,
    });

    await submitNewUser();

    expect(wrapper.text()).toContain("kon niet worden verstuurd");
  });

  describe("een superadmin in de lijst", () => {
    const ACTIONS = ["mdi-pencil", "mdi-link-variant", "mdi-delete"];

    function actionsShown() {
      return ACTIONS.filter((icon) =>
        wrapper.find(`button[icon="${icon}"]`).exists(),
      );
    }

    function showSuperadminTo(role: string) {
      wrapper.unmount();
      users.value = [{ ...user, role: "superadmin" }];
      currentUser.value = { id: 99, role };
      wrapper = mount(UsersPage, { global: { stubs } });
    }

    it("is voor een admin niet te bewerken, te verwijderen of te resetten", () => {
      showSuperadminTo("admin");

      expect(actionsShown()).toEqual([]);
    });

    it("is voor een superadmin wel te beheren", () => {
      showSuperadminTo("superadmin");

      expect(actionsShown()).toEqual(ACTIONS);
    });
  });

  it("toont de rol met haar Nederlandse naam", () => {
    const ROLE_COLUMN = 2;
    expect(wrapper.findAll("td")[ROLE_COLUMN]!.text()).toBe("Gebruiker");
  });

  it("toont tot wanneer een openstaande link geldig is, maar niet de link zelf", () => {
    expect(wrapper.text()).toContain("Actief tot");
    expect(wrapper.text()).not.toContain("/reset-password/");
  });

  async function requestNewLink() {
    await wrapper.get('button[icon="mdi-link-variant"]').trigger("click");
    await flushPromises();
  }

  it("schakelt een nieuwe link voor het eigen account uit en legt uit waarom", async () => {
    wrapper.unmount();
    currentUser.value = { id: String(user.id), role: "admin" };
    wrapper = mount(UsersPage, { global: { stubs } });

    expect(
      wrapper.get('button[icon="mdi-link-variant"]').attributes("disabled"),
    ).toBeDefined();
    expect(wrapper.text()).toContain(
      "Gebruik 'Wachtwoord vergeten' voor je eigen account",
    );
  });

  it("waarschuwt eerst dat een actieve link vervalt en maakt nog geen link", async () => {
    await requestNewLink();

    expect(wrapper.text()).toContain("Er is al een link actief tot");
    expect(createResetLink).not.toHaveBeenCalled();
  });

  it("maakt geen link als de waarschuwing geannuleerd wordt", async () => {
    await requestNewLink();

    await button("Annuleren").trigger("click");
    await flushPromises();

    expect(createResetLink).not.toHaveBeenCalled();
  });

  it("maakt na bevestiging een nieuwe link en toont die om te kopiëren", async () => {
    createResetLink.mockResolvedValue({
      resetLink: RESET_LINK,
      expiresAt: "2099-01-01T00:00:00Z",
      mailSent: true,
    });

    await requestNewLink();
    await button("Link maken").trigger("click");
    await flushPromises();
    await copyLink();

    expect(createResetLink).toHaveBeenCalledWith(user.id);
    expect(clipboard.writeText).toHaveBeenCalledWith(RESET_LINK);
  });

  async function submitEditedUser(changes: Record<string, unknown>) {
    await wrapper.get('button[icon="mdi-pencil"]').trigger("click");
    wrapper
      .findAllComponents(UserFormStub)
      .find((form) => form.props("user")?.id === user.id)!
      .vm.$emit("submit", changes);
    await flushPromises();
  }

  it("slaat een bewerkte gebruiker op onder zijn id", async () => {
    const changes = { username: "updated", name: "User", role: "admin" };
    await submitEditedUser(changes);

    expect(update).toHaveBeenCalledWith(user.id, changes);
  });

  it.each([
    { action: "aanmaken", fail: () => create, submit: () => submitNewUser() },
    {
      action: "wijzigen",
      fail: () => update,
      submit: () =>
        submitEditedUser({ username: "taken", name: null, role: "user" }),
    },
  ])(
    "meldt bij $action dat de gebruikersnaam al bestaat",
    async ({ fail, submit }) => {
      fail().mockRejectedValueOnce({ statusCode: 409 });

      await submit();

      expect(showError).toHaveBeenCalledWith(
        "Deze gebruikersnaam is al in gebruik",
      );
    },
  );

  it.each([
    { action: "aanmaken", fail: () => create, submit: () => submitNewUser() },
    {
      action: "wijzigen",
      fail: () => update,
      submit: () =>
        submitEditedUser({ username: "x", name: null, role: "user" }),
    },
  ])("meldt een andere fout bij $action", async ({ fail, submit }) => {
    fail().mockRejectedValueOnce({ statusCode: 500 });

    await submit();

    expect(showError).toHaveBeenCalledWith(
      "De gebruiker kon niet worden opgeslagen",
    );
  });

  it("verwijdert een gebruiker na bevestiging", async () => {
    await wrapper.get('button[icon="mdi-delete"]').trigger("click");

    await button("Verwijderen").trigger("click");
    await flushPromises();

    expect(remove).toHaveBeenCalledWith(user.id);
  });

  // Bij 422 legt de server uit waarom, zoals bij de laatste admin.
  it.each([
    {
      action: "wijzigen",
      fail: () => update,
      submit: () =>
        submitEditedUser({ username: "x", name: null, role: "user" }),
    },
    {
      action: "verwijderen",
      fail: () => remove,
      submit: async () => {
        await wrapper.get('button[icon="mdi-delete"]').trigger("click");
        await button("Verwijderen").trigger("click");
        await flushPromises();
      },
    },
  ])("toont bij $action de uitleg van de server", async ({ fail, submit }) => {
    const message = "De laatste admin kan niet worden verwijderd";
    fail().mockRejectedValueOnce({ statusCode: 422, data: { message } });

    await submit();

    expect(showError).toHaveBeenCalledWith(message);
  });

  it("meldt een mislukte verwijdering", async () => {
    remove.mockRejectedValueOnce({ statusCode: 500 });
    await wrapper.get('button[icon="mdi-delete"]').trigger("click");
    await button("Verwijderen").trigger("click");
    await flushPromises();

    expect(showError).toHaveBeenCalledWith(
      "De gebruiker kon niet worden verwijderd",
    );
  });

  it("meldt dat een nieuwe link maken mislukt en ververst de lijst niet", async () => {
    createResetLink.mockRejectedValueOnce({ statusCode: 500 });
    await requestNewLink();
    await button("Link maken").trigger("click");
    await flushPromises();

    expect(showError).toHaveBeenCalledWith("Kon geen nieuwe link maken");
    expect(refreshUsers).not.toHaveBeenCalled();
  });

  it.each([
    {
      action: "aanmaken",
      run: async () => {
        create.mockResolvedValue({ ...user, resetLink: RESET_LINK });
        await submitNewUser();
      },
    },
    {
      action: "wijzigen",
      run: () => submitEditedUser({ username: "x", name: null, role: "user" }),
    },
    {
      action: "verwijderen",
      run: async () => {
        await wrapper.get('button[icon="mdi-delete"]').trigger("click");
        await button("Verwijderen").trigger("click");
      },
    },
    {
      action: "een nieuwe link maken",
      run: async () => {
        createResetLink.mockResolvedValue({ resetLink: RESET_LINK });
        await requestNewLink();
        await button("Link maken").trigger("click");
      },
    },
  ])("ververst de lijst na $action", async ({ run }) => {
    await run();
    await flushPromises();

    expect(refreshUsers).toHaveBeenCalledOnce();
  });
});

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

describe("tekstbeheer", () => {
  const refresh = vi.fn();
  /** Een voorbeeld wordt na zoveel tekens afgebroken. */
  const PREVIEW_LENGTH = 100;
  const shortText = "x".repeat(5);
  const longText = "x".repeat(150);

  const texts = [
    { key: "0", text: `<p>${shortText}</p>`, text_type: "plain" },
    { key: "1", text: `<p>${longText}</p>`, text_type: "rich" },
    { key: "2", text: `<p>${longText}</p>`, text_type: "url" },
  ].map((entry) => ({
    ...entry,
    // UTC, zoals SQLite de tijd bewaart; tekst 1 is in de zomer gewijzigd.
    updated_at:
      entry.key === "1" ? "2026-07-15 10:00:00" : "2026-01-15 10:00:00",
    updated_by_name: null,
  }));

  beforeEach(() => {
    refresh.mockReset();
    vi.stubGlobal("useAdminTexts", () => ({ data: ref(texts), refresh }));
    vi.stubGlobal("formatDbTimestamp", formatDbTimestamp);
    wrapper = mount(TextsPage, {
      global: { stubs, directives: { tooltip: () => {} } },
    });
  });

  /** De rij van de tekst met deze sleutel. */
  function row(key: string) {
    return wrapper
      .findAll("tbody tr")
      .find((tr) => tr.find("td").text() === key)!;
  }

  // Elk teksttype heeft een Nederlandse naam in de kolom Type.
  it.each([
    { key: "0", label: "Platte tekst" },
    { key: "1", label: "Rijke tekst" },
    { key: "2", label: "URL" },
  ])("toont het type van tekst $key als '$label'", ({ key, label }) => {
    expect(row(key).text()).toContain(label);
  });

  it.each([
    { season: "winter", key: "0", shown: "11:00" },
    { season: "zomer", key: "1", shown: "12:00" },
  ])(
    "toont een wijziging om 10:00 UTC in de $season als $shown",
    ({ key, shown }) => {
      expect(row(key).text()).toContain(shown);
    },
  );

  it("toont een korte tekst zonder HTML als voorbeeld", () => {
    expect(row("0").text()).toContain(shortText);
  });

  it("kort een lange tekst in het voorbeeld af met ...", () => {
    expect(row("1").text()).toContain(
      `${longText.slice(0, PREVIEW_LENGTH)}...`,
    );
  });

  it("opent de editor met de gekozen tekst", async () => {
    await row("0").get("button").trigger("click");

    const editor = wrapper.getComponent(TextEditorStub);
    expect(editor.props("modelValue")).toBe(true);
    expect(editor.props("entry").key).toBe("0");
  });

  it("ververst de lijst nadat de editor heeft opgeslagen", () => {
    wrapper.getComponent(TextEditorStub).vm.$emit("saved");

    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

describe("importwizard", () => {
  // -------------------------------------------------------------------------
  // Testdata
  // -------------------------------------------------------------------------

  const FILE_NAME = "knelpunten.geojson";
  const IMAGE_URL = "https://img.test/a.png";
  /** Wat de nep-downloadImage teruggeeft voor een gelukte afbeelding. */
  const IMAGE_REFERENCE = "import-image:abc";
  const IMPORT_TAG = "import-20261128-1530";
  /** Paletkleur die het dichtst bij #ff0000 (de kleur in het bestand) ligt. */
  const PALETTE_RED = "#E31E1E";
  const PALETTE_PURPLE = "#9D4EDD";

  /**
   * Twee objecten zoals uit een KML-export: name, description en folder.
   * "Brug" heeft een afbeelding in de beschrijving en een kleur in het bestand.
   */
  const geojson = {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: {
          name: "Brug",
          description: `Tekst<img src="${IMAGE_URL}">`,
          folder: "Knelpunten",
          // Kleur uit de stijl van het bestand; wordt niet als veld aangeboden.
          "icon-color": "#ff0000",
          urgentie: "Hoog",
        },
        geometry: { type: "Point", coordinates: [6, 52] },
      },
      {
        type: "Feature",
        properties: { name: "Weg", folder: "Routes", urgentie: "" },
        geometry: {
          type: "LineString",
          coordinates: [
            [6, 52],
            [6.1, 52.1],
          ],
        },
      },
    ],
  };

  /** Wat de nep-server na een geslaagde import teruggeeft. */
  const importResult = {
    issues: 2,
    categories: 1,
    tag: IMPORT_TAG,
    issuesWithImage: 1,
    images: 1,
    removedImages: 0,
    newTags: 1,
  };

  // -------------------------------------------------------------------------
  // Nep-onderdelen en hulpfuncties
  // -------------------------------------------------------------------------

  /** VStepper: toont alleen de slot van de huidige stap. */
  const Stepper = defineComponent({
    name: "VStepper",
    props: ["modelValue"],
    setup(props, { slots }) {
      return () => h("div", slots[`item.${props.modelValue}`]?.());
    },
  });
  /** Een invoerveld dat alleen zijn label en foutmelding toont. */
  const Input = (name: string) =>
    defineComponent({
      name,
      props: [
        "modelValue",
        "label",
        "ariaLabel",
        "items",
        "value",
        "disabled",
        "errorMessages",
      ],
      emits: ["update:modelValue"],
      template:
        "<div><span>{{ label }}</span><slot name='label' /><span>{{ errorMessages }}</span></div>",
    });
  const importStubs = {
    ...stubs,
    VStepper: Stepper,
    VFileInput: Input("VFileInput"),
    VSelect: Input("VSelect"),
    VCheckbox: Input("VCheckbox"),
    VCheckboxBtn: Input("VCheckboxBtn"),
    VProgressLinear: true,
    VColorPicker: Input("VColorPicker"),
    TagSelect: Input("TagSelect"),
    VMenu: defineComponent({
      setup(_, { slots }) {
        return () =>
          h("div", [slots.activator?.({ props: {} }), slots.default?.()]);
      },
    }),
    VList: Slot,
    VListItem: defineComponent({
      props: ["title", "subtitle"],
      template: "<div>{{ title }} {{ subtitle }}</div>",
    }),
  };
  const components = {
    ImportSourceStep,
    ImportSettingsStep,
    ImportCategoryStep,
    ImportConfirmStep,
    ImportTagTable,
    ImportValueLabel,
    CategoryColorPicker,
  };
  const navigate = vi.fn();
  const downloadImage = vi.fn();
  const importIssues = vi.fn();
  const refreshCategories = vi.fn();

  const TITLE_FIELD = "Gegevensveld voor titel (optioneel)";
  const CATEGORY_FIELD = "Gegevensveld voor categorie (optioneel)";
  const TAG_FIELD = "Gegevensveld voor tags (optioneel)";

  beforeEach(() => {
    vi.stubGlobal("readImportFile", readImportFile);
    vi.stubGlobal("useImportApi", () => ({ downloadImage, importIssues }));
    vi.stubGlobal("useImportImages", useImportImages);
    vi.stubGlobal("useImportMappings", useImportMappings);
    vi.stubGlobal("navigateTo", navigate);
    vi.stubGlobal("useCategories", () => ({
      categories,
      refresh: refreshCategories,
    }));
    categories.value = [{ id: 1, name: "Routes" }];
    navigate.mockReset();
    refreshCategories.mockReset();
    downloadImage.mockReset().mockResolvedValue(IMAGE_REFERENCE);
    importIssues.mockReset().mockResolvedValue(importResult);
    wrapper = mount(ImportPage, {
      global: { stubs: importStubs, components },
    });
  });

  /** Kiest een bestand en wacht tot het is ingelezen of een fout geeft. */
  function chooseFile(content: File | File[] | []) {
    wrapper
      .findComponent({ name: "VFileInput" })
      .vm.$emit("update:modelValue", content);
  }

  async function loadFile(collection: object, fileName = FILE_NAME) {
    chooseFile(new File([JSON.stringify(collection)], fileName));
    await vi.waitFor(() => expect(wrapper.text()).toContain("objecten"));
  }

  async function next() {
    await button("Volgende").trigger("click");
    await flushPromises();
  }

  /** Een keuzelijst, gevonden op label of aria-label. */
  function select(label: string) {
    return wrapper
      .findAllComponents({ name: "VSelect" })
      .find((c) => (c.props("label") ?? c.props("ariaLabel")) === label)!;
  }

  async function choose(label: string, value: unknown) {
    select(label).vm.$emit("update:modelValue", value);
    await flushPromises();
  }

  /** Het naamveld van de nieuwe categorie (begint met de waarde uit het bestand). */
  function newCategoryNameInput() {
    return wrapper
      .findAll("input")
      .find((i) => i.element.value === "Knelpunten")!;
  }

  async function toSettingsStep(collection: object = geojson) {
    await loadFile(collection);
    await next();
  }

  /** Naar de categoriestap, met urgentie als veld voor tags. */
  async function toCategoryStep() {
    await toSettingsStep();
    await choose(TAG_FIELD, "urgentie");
    await next();
  }

  /** Knelpunten wordt een nieuwe categorie, Routes de bestaande categorie 1. */
  async function chooseCategories() {
    await choose("Categorie voor Knelpunten", "new");
    await choose("Categorie voor Routes", 1);
  }

  /**
   * Naar de bevestigstap: urgentie "Hoog" krijgt tags, Knelpunten wordt een
   * nieuwe paarse categorie en Routes categorie 1.
   */
  async function toConfirmStep() {
    await toCategoryStep();
    wrapper
      .findAllComponents({ name: "TagSelect" })
      .find((tags) => tags.props("label") === "Tags voor Hoog")!
      .vm.$emit("update:modelValue", ["gevaarlijk", "Nieuw"]);
    await chooseCategories();
    wrapper
      .findComponent({ name: "VColorPicker" })
      .vm.$emit("update:modelValue", PALETTE_PURPLE);
    await next();
  }

  /** Zonder categorieveld: alle objecten gaan naar categorie 1. */
  async function toConfirmStepWithOneCategory() {
    await toSettingsStep();
    await choose(CATEGORY_FIELD, null);
    await next();
    await choose("Categorie voor Alle objecten", 1);
    await next();
  }

  async function runImport() {
    await button("Importeren").trigger("click");
    await flushPromises();
  }

  /** Wat de wizard naar de server stuurde. */
  function importRequest() {
    return importIssues.mock.calls[0]![0];
  }

  // -------------------------------------------------------------------------
  // Tests
  // -------------------------------------------------------------------------

  describe("bestand kiezen", () => {
    it("toont het aantal objecten met een geometrie", async () => {
      await loadFile(geojson);

      expect(wrapper.text()).toContain("2 objecten");
    });

    it("weigert een bestand met een onbekende extensie", async () => {
      chooseFile(new File(["x"], "kaart.csv"));

      await vi.waitFor(() =>
        expect(wrapper.text()).toContain("Kies een .geojson-"),
      );
    });

    it("wist de foutmelding als het bestand wordt weggehaald", async () => {
      chooseFile(new File(["x"], "kaart.csv"));
      await vi.waitFor(() =>
        expect(wrapper.text()).toContain("Kies een .geojson-"),
      );

      chooseFile([]);
      await flushPromises();

      expect(wrapper.text()).not.toContain("Kies een .geojson-");
    });
  });

  describe("instellingen", () => {
    it("kiest het KML-veld name als titel", async () => {
      await toSettingsStep();

      expect(select(TITLE_FIELD).props("modelValue")).toBe("name");
    });

    it("kiest het KML-veld folder als categorie", async () => {
      await toSettingsStep();

      expect(select(CATEGORY_FIELD).props("modelValue")).toBe("folder");
    });

    it("biedt de overige velden aan voor de beschrijving, met een voorbeeldwaarde", async () => {
      await toSettingsStep();

      expect(wrapper.text()).toContain("urgentie — Hoog");
    });

    it("biedt het titelveld niet aan voor de beschrijving", async () => {
      await toSettingsStep();

      expect(wrapper.text()).not.toContain("name — Brug");
    });

    it("haalt een veld uit de beschrijving zodra het de titel wordt", async () => {
      await toSettingsStep();

      await choose(TITLE_FIELD, "urgentie");

      expect(wrapper.text()).not.toContain("urgentie —");
    });

    describe("Google My Maps zonder mappen", () => {
      const point = (name: string, icoon: string, icon: string) => ({
        type: "Feature",
        properties: { name, icoon, icon },
        geometry: { type: "Point", coordinates: [6, 52] },
      });
      const myMaps = {
        type: "FeatureCollection",
        features: [
          point("A", "icon-1899-FF5252", "https://img.test/rood.png"),
          point("B", "icon-ci-2", "https://img.test/eigen.png"),
        ],
      };

      it("kiest het icoon als categorie", async () => {
        await toSettingsStep(myMaps);

        expect(select(CATEGORY_FIELD).props("modelValue")).toBe("icoon");
      });

      it("toont bij elke categoriewaarde het icoon", async () => {
        await toSettingsStep(myMaps);
        await next();

        expect(
          wrapper.findAll(".source-icon").map((img) => img.attributes("src")),
        ).toEqual(["https://img.test/rood.png", "https://img.test/eigen.png"]);
      });
    });
  });

  describe("categorieën en tags", () => {
    it("biedt per waarde van het tagveld een tagkeuze aan", async () => {
      await toCategoryStep();

      const labels = wrapper
        .findAllComponents({ name: "TagSelect" })
        .map((tags) => tags.props("label"));
      expect(labels.sort()).toEqual(["Tags voor (leeg)", "Tags voor Hoog"]);
    });

    it("kiest geen categorie vanzelf en vraagt erom", async () => {
      await toCategoryStep();

      expect(wrapper.text()).toContain('Kies een categorie voor "Knelpunten".');
    });

    it("gaat niet verder zolang niet elke waarde een categorie heeft", async () => {
      await toCategoryStep();

      expect(button("Volgende").attributes("disabled")).toBeDefined();
    });

    it("weigert een nieuwe categorie met de naam van een bestaande", async () => {
      await toCategoryStep();
      await chooseCategories();

      await newCategoryNameInput().setValue("Routes");

      expect(wrapper.text()).toContain('Categorie "Routes" bestaat al');
    });

    it("weigert een nieuwe categorie zonder naam", async () => {
      await toCategoryStep();
      await chooseCategories();

      await newCategoryNameInput().setValue(" ");

      expect(wrapper.text()).toContain("een naam");
    });

    it("toont de kleur uit het bestand", async () => {
      await toCategoryStep();
      await chooseCategories();

      expect(wrapper.get(".source-color").attributes("title")).toBe(
        "Kleur in het bestand: #ff0000",
      );
    });

    it("geeft een nieuwe categorie de paletkleur die het dichtst bij de kleur uit het bestand ligt", async () => {
      await toCategoryStep();
      await chooseCategories();

      expect(
        wrapper.findComponent({ name: "VColorPicker" }).props("modelValue"),
      ).toBe(PALETTE_RED);
    });

    describe("zonder categorieveld", () => {
      beforeEach(async () => {
        await toSettingsStep();
        await choose(CATEGORY_FIELD, null);
        await next();
      });

      it("vraagt één categorie voor alle objecten", () => {
        expect(wrapper.text()).toContain(
          "Kies de categorie voor alle objecten.",
        );
      });

      it("vraagt om minstens één waarde als alles is uitgevinkt", async () => {
        wrapper
          .findComponent({ name: "VCheckboxBtn" })
          .vm.$emit("update:modelValue", false);
        await flushPromises();

        expect(wrapper.text()).toContain("Selecteer minstens één waarde.");
      });
    });
  });

  describe("bevestigen", () => {
    it("downloadt de afbeeldingen uit de beschrijvingen", async () => {
      await toConfirmStep();

      expect(downloadImage).toHaveBeenCalledWith(IMAGE_URL);
    });

    // Samenvatting: 2 objecten, Knelpunten wordt nieuw, 1 afbeelding.
    it.each([
      { summary: "2 onderwerpen" },
      { summary: "1 nieuwe categorieën" },
      { summary: "1 van 1 verwerkt" },
    ])("vat samen: $summary", async ({ summary }) => {
      await toConfirmStep();

      expect(wrapper.text()).toContain(summary);
    });

    describe("met een ongeldige geometrie", () => {
      beforeEach(async () => {
        const invalid = structuredClone(geojson);
        invalid.features[0]!.geometry = {
          type: "Point",
          coordinates: [999, 0],
        };
        await toSettingsStep(invalid);
        await next();
        await choose("Categorie voor Knelpunten", 1);
        await choose("Categorie voor Routes", 1);
        await next();
      });

      it("meldt welk object ongeldig is", () => {
        expect(wrapper.text()).toContain(
          "Object 1: coördinaten zijn geen WGS84",
        );
      });

      it("importeert niet", () => {
        expect(button("Importeren").attributes("disabled")).toBeDefined();
      });
    });

    describe("als een afbeelding niet te downloaden is", () => {
      beforeEach(async () => {
        downloadImage.mockRejectedValue(new Error("HTTP 404"));
        await toConfirmStepWithOneCategory();
      });

      it("meldt hoeveel afbeeldingen mislukt zijn", () => {
        expect(wrapper.text()).toContain("1 mislukt");
      });

      it("toont de mislukte afbeelding met de fout", () => {
        expect(wrapper.text()).toContain(`${IMAGE_URL} HTTP 404`);
      });

      it("importeert niet zonder een besluit over de mislukte afbeelding", () => {
        expect(button("Importeren").attributes("disabled")).toBeDefined();
      });

      it("probeert de afbeelding opnieuw", async () => {
        await button("Opnieuw proberen").trigger("click");
        await flushPromises();

        expect(downloadImage).toHaveBeenCalledTimes(2);
      });

      it("importeert desgewenst zonder de mislukte afbeelding", async () => {
        wrapper
          .findAllComponents({ name: "VCheckbox" })
          .find(
            (c) =>
              c.props("label") === "Importeren zonder de mislukte afbeeldingen",
          )!
          .vm.$emit("update:modelValue", true);
        await flushPromises();

        await runImport();

        expect(importRequest().geojson.features[0].properties.description).toBe(
          "Tekst",
        );
      });
    });
  });

  describe("importeren", () => {
    beforeEach(async () => {
      await toConfirmStep();
      await runImport();
    });

    it("vervangt afbeeldingen in de beschrijving door de opgeslagen versie", () => {
      expect(importRequest().geojson.features[0].properties.description).toBe(
        `Tekst<img src="${IMAGE_REFERENCE}">`,
      );
    });

    it("stuurt de gekozen instellingen mee", () => {
      expect(importRequest().settings).toMatchObject({
        title: "knelpunten",
        titleField: "name",
        categoryField: "folder",
        htmlField: "description",
        tagField: "urgentie",
        fields: ["name", "description", "folder", "urgentie"],
      });
    });

    it("stuurt de gekozen tags per waarde mee", () => {
      expect(importRequest().tagMappings).toEqual({
        Hoog: ["gevaarlijk", "Nieuw"],
      });
    });

    it("stuurt de gekozen categorie per waarde mee", () => {
      expect(importRequest().mappings).toEqual({
        Knelpunten: { name: "Knelpunten", color: PALETTE_PURPLE },
        Routes: { category_id: 1 },
      });
    });

    it("stuurt de bestandsnaam mee", () => {
      expect(importRequest().fileName).toBe(FILE_NAME);
    });

    it("ververst daarna de categorieën", () => {
      expect(refreshCategories).toHaveBeenCalled();
    });

    // Het verslag volgt uit importResult van de nep-server.
    it.each([
      { line: "2 onderwerpen geïmporteerd" },
      { line: "1 nieuwe categorieën" },
      { line: "1 nieuwe tags" },
      { line: "1 onderwerpen met afbeelding, 1 zonder" },
      { line: `de tag ${IMPORT_TAG}` },
    ])("toont in het verslag: $line", ({ line }) => {
      expect(wrapper.text()).toContain(line);
    });

    it("meldt geen overgeslagen afbeeldingen als alles gelukt is", () => {
      expect(wrapper.text()).not.toContain("overgeslagen");
    });

    it("toont de geïmporteerde onderwerpen op de kaart via de importtag", async () => {
      await button("Bekijk op de kaart").trigger("click");

      expect(navigate).toHaveBeenCalledWith({
        path: "/",
        query: { tag: IMPORT_TAG },
      });
    });

    it("begint een nieuwe import bij de bestandskeuze", async () => {
      await button("Nieuwe import").trigger("click");

      expect(wrapper.text()).toContain("Kies een GeoJSON-");
    });
  });

  describe("als de server de import weigert", () => {
    beforeEach(async () => {
      importIssues.mockRejectedValueOnce({
        data: { message: "Server weigert" },
      });
      await toConfirmStepWithOneCategory();
      await runImport();
    });

    it("toont de foutmelding van de server", () => {
      expect(wrapper.text()).toContain("Server weigert");
    });

    it("kan terug naar de categoriestap", async () => {
      await button("Vorige").trigger("click");

      expect(wrapper.text()).toContain("Kies de categorie");
    });
  });
});
