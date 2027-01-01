// @vitest-environment jsdom
//
// Gebruikersbeheer. Echt: de pagina, de dialogen en useRoles. Mocks: useUsersApi
// en UserForm, dat elders getest wordt.
// Opzet: helpers/adminPages.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, flushPromises, type VueWrapper } from "@vue/test-utils";
import { ref } from "vue";
import {
  childStub,
  setupAdminPage,
  showError,
  stubs,
} from "../../helpers/adminPages";
import UsersPage from "../../../app/pages/admin/users/index.vue";
import UserEditDialog from "../../../app/components/user/UserEditDialog.vue";
import UserDeleteDialog from "../../../app/components/user/UserDeleteDialog.vue";
import UserNewLinkDialog from "../../../app/components/user/UserNewLinkDialog.vue";
import UserResetLinkDialog from "../../../app/components/user/UserResetLinkDialog.vue";
import { useRoles } from "../../../app/composables/useRoles";

setupAdminPage();

let wrapper: VueWrapper;
afterEach(() => wrapper.unmount());

const UserFormStub = childStub("UserForm");

const pageStubs = {
  ...stubs,
  UserForm: UserFormStub,
  UserEditDialog,
  UserDeleteDialog,
  UserNewLinkDialog,
  UserResetLinkDialog,
};
const create = vi.fn();
const createResetLink = vi.fn();
const update = vi.fn();
const remove = vi.fn();
const users = ref<Record<string, unknown>[]>([]);

beforeEach(() => {
  create.mockReset();
  createResetLink.mockReset();
  update.mockReset();
  remove.mockReset();
  vi.stubGlobal("useUsersApi", () => ({
    create,
    createResetLink,
    update,
    remove,
  }));
  vi.stubGlobal("useRuntimeConfig", () => ({
    public: { appUrl: "https://example.test" },
  }));
});

function button(text: string) {
  return wrapper.findAll("button").find((b) => b.text().trim() === text)!;
}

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
    wrapper = mount(UsersPage, { global: { stubs: pageStubs } });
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
      wrapper = mount(UsersPage, { global: { stubs: pageStubs } });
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
    wrapper = mount(UsersPage, { global: { stubs: pageStubs } });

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
