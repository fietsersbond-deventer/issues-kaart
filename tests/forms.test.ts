// @vitest-environment jsdom
//
// Formulieren voor inloggen, wachtwoorden en gebruikers: LoginForm,
// PasswordInput, NewPassword en UserForm.
//
// Echt: de componenten. Nep: Vuetify (eenvoudige stubs uit helpers/ui; een
// tekstveld is een <input>), useUserSession().fetch, useRoute (de query van
// de loginpagina), $fetch (inloggen en de servercontrole van de
// wachtwoordsterkte) en navigateTo. In UserForm is VSelect ook een gewoon tekstveld.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { ref } from "vue";
import LoginForm from "../app/components/LoginForm.vue";
import PasswordInput from "../app/components/PasswordInput.vue";
import NewPassword from "../app/components/NewPassword.vue";
import UserForm from "../app/components/user/UserForm.vue";
import { Field, Form, uiStubs } from "./helpers/ui";
import { vueGlobals } from "./helpers/vue";

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

const USERNAME = "user@example.test";
const PASSWORD = "pw";
const LOGIN_ERROR = "Ongeldige gebruikersnaam of wachtwoord.";

/** Antwoord van de sterktecontrole voor een zwak wachtwoord. */
const weakPasswordCheck = {
  score: 1,
  isStrong: false,
  feedback: { warning: "Too simple", suggestions: ["Use more words"] },
};

const existingUser = {
  id: 1,
  username: "existing",
  name: "Name",
  role: "admin",
};

// ---------------------------------------------------------------------------
// Mounten en hulpfuncties
// ---------------------------------------------------------------------------

const refreshSession = vi.fn();
const fetch = vi.fn();
const navigate = vi.fn();
let routeQuery: Record<string, unknown> = {};

let wrapper: VueWrapper;

async function submit() {
  await wrapper.get("form").trigger("submit");
  await flushPromises();
}

/** Het (eerste) tekstveld, met de props die de component eraan geeft. */
function field() {
  return wrapper.getComponent(Field);
}

/** Klikt op het oog-icoon in het wachtwoordveld. */
async function clickEye() {
  field().vm.$emit("click:append-inner");
  await flushPromises();
}

/** De laatst gemelde wachtwoordsterkte. */
function reportedStrength() {
  return wrapper.emitted("strength-change")?.at(-1)?.[0];
}

beforeEach(() => {
  vueGlobals();
  vi.stubGlobal("useUserSession", () => ({
    fetch: refreshSession,
    user: ref({ role: "admin" }),
  }));
  vi.stubGlobal("$fetch", fetch);
  vi.stubGlobal("navigateTo", navigate);
  vi.stubGlobal("useRoute", () => ({ query: routeQuery }));
  vi.spyOn(console, "error").mockImplementation(() => {});
  refreshSession.mockReset();
  fetch.mockReset();
  navigate.mockReset();
  routeQuery = {};
});

afterEach(() => {
  wrapper.unmount();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("inlogformulier", () => {
  function mountLoginForm() {
    wrapper = mount(LoginForm, {
      global: {
        mocks: { navigateTo: navigate },
        stubs: { ...uiStubs, PasswordInput: Field },
      },
    });
  }

  async function fillIn() {
    const [usernameInput, passwordInput] = wrapper.findAll("input");
    await usernameInput!.setValue(USERNAME);
    await passwordInput!.setValue(PASSWORD);
  }

  beforeEach(async () => {
    mountLoginForm();
    await fillIn();
  });

  it("logt in met gebruikersnaam en wachtwoord en gaat daarna naar de kaart", async () => {
    await submit();

    expect(fetch).toHaveBeenCalledWith("/api/auth/login", {
      method: "POST",
      body: { username: USERNAME, password: PASSWORD },
    });
    expect(refreshSession).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith("/kaart");
  });

  it("gaat na het inloggen terug naar de pagina uit ?redirect", async () => {
    wrapper.unmount();
    routeQuery = { redirect: "/admin/users?page=2" };
    mountLoginForm();
    await fillIn();

    await submit();

    expect(navigate).toHaveBeenCalledWith("/admin/users?page=2");
  });

  it.each([
    ["een externe URL", "https://example.test/admin"],
    ["een protocol-relatieve URL", "//example.test/admin"],
    ["een pad met backslash", "/\\example.test"],
    ["meerdere waarden", ["/admin", "/lijst"]],
  ])("negeert %s in ?redirect", async (_label, redirect) => {
    wrapper.unmount();
    routeQuery = { redirect };
    mountLoginForm();
    await fillIn();

    await submit();

    expect(navigate).toHaveBeenCalledWith("/kaart");
  });

  it("toont een foutmelding als inloggen mislukt", async () => {
    fetch.mockRejectedValueOnce(new Error("denied"));

    await submit();

    expect(wrapper.text()).toContain(LOGIN_ERROR);
  });

  it("maakt de velden weer bruikbaar na een mislukte poging", async () => {
    fetch.mockRejectedValueOnce(new Error("denied"));

    await submit();

    expect(field().props("disabled")).toBe(false);
  });

  it("wist de foutmelding bij een nieuwe poging", async () => {
    fetch.mockRejectedValueOnce(new Error("denied"));
    await submit();

    await submit();

    expect(wrapper.text()).not.toContain(LOGIN_ERROR);
  });

  it("gaat met 'Wachtwoord vergeten?' naar de herstelpagina", async () => {
    await wrapper.findAll("button").at(-1)!.trigger("click");

    expect(navigate).toHaveBeenCalledWith("/reset-password");
  });
});

describe("wachtwoordveld", () => {
  beforeEach(() => {
    wrapper = mount(PasswordInput, {
      props: { modelValue: "secret" },
      global: { stubs: uiStubs },
    });
  });

  it("verbergt het wachtwoord standaard", () => {
    expect(field().props("type")).toBe("password");
  });

  it("toont het wachtwoord na een klik op het oog", async () => {
    await clickEye();

    expect(field().props("type")).toBe("text");
  });

  it("geeft een gewijzigd wachtwoord door aan het model", async () => {
    await wrapper.get("input").setValue("updated");

    expect(wrapper.emitted("update:modelValue")?.at(-1)).toEqual(["updated"]);
  });
});

describe("nieuw wachtwoord met sterktecontrole", () => {
  beforeEach(() => {
    wrapper = mount(NewPassword, {
      props: { modelValue: "", token: "reset-token" },
      global: { stubs: { ...uiStubs, VProgressLinear: true } },
    });
  });

  it("eist een wachtwoord", () => {
    const [required] = field().props("rules");

    expect(required("")).toBe("Wachtwoord is verplicht");
  });

  it("toont de waarschuwing van de server", async () => {
    fetch.mockResolvedValueOnce(weakPasswordCheck);

    await wrapper.get("input").setValue("weak");
    await flushPromises();

    expect(wrapper.text()).toContain("Too simple");
  });

  it("stuurt het token uit de resetlink mee naar de sterktecontrole", async () => {
    fetch.mockResolvedValueOnce(weakPasswordCheck);

    await wrapper.get("input").setValue("weak");
    await flushPromises();

    expect(fetch).toHaveBeenCalledWith("/api/auth/check-password", {
      method: "POST",
      body: { password: "weak", token: "reset-token" },
    });
  });

  it("toont de suggesties van de server", async () => {
    fetch.mockResolvedValueOnce(weakPasswordCheck);

    await wrapper.get("input").setValue("weak");
    await flushPromises();

    expect(wrapper.text()).toContain("Use more words");
  });

  it("meldt de sterkte die de server teruggeeft", async () => {
    fetch.mockResolvedValueOnce(weakPasswordCheck);

    await wrapper.get("input").setValue("weak");
    await flushPromises();

    expect(reportedStrength()).toEqual({ score: 1, isStrong: false });
  });

  it("toont het wachtwoord na een klik op het oog", async () => {
    await clickEye();

    expect(field().props("type")).toBe("text");
  });

  it("toont een foutmelding als de controle mislukt", async () => {
    fetch.mockRejectedValueOnce(new Error("offline"));

    await wrapper.get("input").setValue("longer");
    await flushPromises();

    expect(wrapper.text()).toContain("Kan wachtwoordsterkte niet controleren");
  });

  it("meldt een ongeldige resetlink als de server de controle weigert", async () => {
    fetch.mockRejectedValueOnce(
      Object.assign(new Error("401"), { statusCode: 401 }),
    );

    await wrapper.get("input").setValue("longer");
    await flushPromises();

    expect(wrapper.emitted("invalid-token")).toHaveLength(1);
    expect(reportedStrength()).toEqual({ score: 0, isStrong: false });
  });

  it("meldt een zwak wachtwoord als de controle mislukt", async () => {
    fetch.mockRejectedValueOnce(new Error("offline"));

    await wrapper.get("input").setValue("longer");
    await flushPromises();

    expect(reportedStrength()).toEqual({ score: 0, isStrong: false });
  });

  it("meldt een zwak wachtwoord als het veld leeg wordt gemaakt", async () => {
    fetch.mockResolvedValueOnce(weakPasswordCheck);
    await wrapper.get("input").setValue("weak");
    await flushPromises();

    await wrapper.get("input").setValue("");
    await flushPromises();

    expect(reportedStrength()).toEqual({ score: 0, isStrong: false });
  });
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
