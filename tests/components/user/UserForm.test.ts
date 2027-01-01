// @vitest-environment jsdom
//
// UserForm: een gebruiker toevoegen of wijzigen. Mocks: Vuetify; een tekstveld en
// VSelect zijn een <input>.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { ref } from "vue";
import UserForm from "../../../app/components/user/UserForm.vue";
import { Field, Form, uiStubs } from "../../helpers/ui";
import { vueGlobals } from "../../helpers/vue";

const existingUser = {
  id: 1,
  username: "existing",
  name: "Name",
  role: "admin",
};

const refreshSession = vi.fn();
let wrapper: VueWrapper;

async function submit() {
  await wrapper.get("form").trigger("submit");
  await flushPromises();
}

beforeEach(() => {
  vueGlobals();
  vi.stubGlobal("useUserSession", () => ({
    fetch: refreshSession,
    user: ref({ role: "admin" }),
  }));
  vi.spyOn(console, "error").mockImplementation(() => {});
  refreshSession.mockReset();
});

afterEach(() => {
  wrapper.unmount();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("gebruikersformulier", () => {
  const stubs = { ...uiStubs, VSelect: Field };

  describe("nieuwe gebruiker", () => {
    beforeEach(async () => {
      wrapper = mount(UserForm, { global: { stubs } });
      // Velden: gebruikersnaam, naam, rol.
      await wrapper.findAll("input")[0]!.setValue("new");
    });

    it("vraagt geen wachtwoord", () => {
      expect(wrapper.findAll("input")).toHaveLength(3);
    });

    it("verstuurt de gebruiker zonder wachtwoord, met rol 'user'", async () => {
      await submit();

      expect(wrapper.emitted("submit")?.at(-1)).toEqual([
        { username: "new", name: null, role: "user" },
      ]);
    });

    it("verstuurt niets zolang het formulier ongeldig is", async () => {
      wrapper.getComponent(Form).vm.$emit("update:modelValue", false);
      await flushPromises();

      await submit();

      expect(wrapper.emitted("submit")).toBeUndefined();
    });

    it("meldt annuleren", async () => {
      await wrapper.findAll("button").at(-1)!.trigger("click");

      expect(wrapper.emitted("cancel")).toHaveLength(1);
    });
  });

  it("verstuurt bij bewerken de gegevens van de gebruiker", async () => {
    wrapper = mount(UserForm, {
      props: { user: existingUser },
      global: { stubs },
    });

    await submit();

    expect(wrapper.emitted("submit")?.[0]).toEqual([
      { username: "existing", name: "Name", role: "admin" },
    ]);
  });
});
