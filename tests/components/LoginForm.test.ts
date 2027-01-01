// @vitest-environment jsdom
//
// LoginForm: inloggen. Mocks: Vuetify (een tekstveld is een <input>),
// useUserSession().fetch, useRoute, $fetch en navigateTo.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { ref } from "vue";
import LoginForm from "../../app/components/LoginForm.vue";
import { Field, uiStubs } from "../helpers/ui";
import { vueGlobals } from "../helpers/vue";

const USERNAME = "user@example.test";
const PASSWORD = "pw";
const LOGIN_ERROR = "Ongeldige gebruikersnaam of wachtwoord.";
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
