// @vitest-environment jsdom
//
// De pagina's voor wachtwoordherstel: een herstellink aanvragen
// (reset-password/index) en met die link een nieuw wachtwoord instellen
// (reset-password/[token]).
//
// Echt: de pagina's. Nep: Vuetify (eenvoudige stubs uit helpers/ui), $fetch,
// navigateTo en de route, met vast token "reset-token". NewPassword is een
// gewoon tekstveld; de test meldt de wachtwoordsterkte zelf met het event
// `strength-change`, zoals de echte NewPassword na de servercontrole doet.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import RequestPage from "../app/pages/reset-password/index.vue";
import ConfirmPage from "../app/pages/reset-password/[token].vue";
import { vueGlobals } from "./helpers/vue";
import { Field, Slot, uiStubs } from "./helpers/ui";

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

const EMAIL = "user@example.test";
const RESET_TOKEN = "reset-token";
const NEW_PASSWORD = "new-password";

// ---------------------------------------------------------------------------
// Mounten en hulpfuncties
// ---------------------------------------------------------------------------

const fetch = vi.fn();
const navigate = vi.fn();
const stubs = {
  ...uiStubs,
  VLayout: Slot,
  VMain: Slot,
  NewPassword: Field,
  PasswordInput: Field,
};

let wrapper: VueWrapper;

function mountPage(page: typeof RequestPage | typeof ConfirmPage) {
  wrapper = mount(page, { global: { stubs } });
  return wrapper;
}

async function submit() {
  await wrapper.get("form").trigger("submit");
  await flushPromises();
}

/** Vult het nieuwe wachtwoord en de bevestiging in. */
async function fillPasswords(password: string, confirmation: string) {
  const [passwordInput, confirmationInput] = wrapper.findAll("input");
  await passwordInput!.setValue(password);
  await confirmationInput!.setValue(confirmation);
}

/** Meldt namens NewPassword dat het wachtwoord sterk genoeg is. */
async function markPasswordStrong() {
  wrapper
    .findAllComponents(Field)[0]!
    .vm.$emit("strength-change", { score: 4, isStrong: true });
  await flushPromises();
}

beforeEach(() => {
  vueGlobals();
  fetch.mockReset();
  navigate.mockClear();
  vi.stubGlobal("$fetch", fetch);
  vi.stubGlobal("navigateTo", navigate);
  vi.stubGlobal("useTitle", vi.fn());
  vi.stubGlobal("useRoute", () => ({ params: { token: RESET_TOKEN } }));
  vi.stubGlobal("useRuntimeConfig", () => ({ public: { adminName: "Admin" } }));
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

describe("herstellink aanvragen", () => {
  beforeEach(async () => {
    mountPage(RequestPage);
    await wrapper.get("input").setValue(EMAIL);
  });

  it("stuurt het e-mailadres naar de server", async () => {
    fetch.mockResolvedValueOnce({ success: true });

    await submit();

    expect(fetch).toHaveBeenCalledWith("/api/auth/reset-password/request", {
      method: "POST",
      body: { email: EMAIL },
    });
  });

  it("meldt na versturen niet of het account bestaat", async () => {
    fetch.mockResolvedValueOnce({ success: true });

    await submit();

    expect(wrapper.text()).toContain("Als dit e-mailadres bij ons bekend is");
  });

  it("maakt het e-mailveld leeg na versturen", async () => {
    fetch.mockResolvedValueOnce({ success: true });

    await submit();

    expect(wrapper.get("input").element.value).toBe("");
  });

  it("toont een foutmelding als de server onbereikbaar is", async () => {
    fetch.mockRejectedValueOnce(new Error("offline"));

    await submit();

    expect(wrapper.text()).toContain("Er is een fout opgetreden");
  });
});

describe("nieuw wachtwoord instellen", () => {
  beforeEach(() => {
    mountPage(ConfirmPage);
  });

  it("verstuurt een leeg formulier niet", async () => {
    await submit();

    expect(fetch).not.toHaveBeenCalled();
  });

  it("verstuurt een wachtwoord dat niet sterk genoeg is niet", async () => {
    await fillPasswords(NEW_PASSWORD, NEW_PASSWORD);

    await submit();

    expect(fetch).not.toHaveBeenCalled();
  });

  it("geeft het token uit de link aan de sterktecontrole", () => {
    expect(wrapper.findAllComponents(Field)[0]!.attributes("token")).toBe(
      RESET_TOKEN,
    );
  });

  it("meldt een ongeldige of verlopen link zodra de sterktecontrole die weigert", async () => {
    wrapper.findAllComponents(Field)[0]!.vm.$emit("invalid-token");
    await flushPromises();

    expect(wrapper.text()).toContain("De link is ongeldig of verlopen.");
  });

  describe("met een sterk wachtwoord", () => {
    beforeEach(markPasswordStrong);

    it("verstuurt niets als de bevestiging afwijkt", async () => {
      await fillPasswords(NEW_PASSWORD, "different-password");

      await submit();

      expect(fetch).not.toHaveBeenCalled();
    });

    it("schakelt de knop uit als de bevestiging afwijkt", async () => {
      await fillPasswords(NEW_PASSWORD, "different-password");

      expect(wrapper.get("button").attributes("disabled")).toBeDefined();
    });

    it("stuurt het token uit de link en het nieuwe wachtwoord naar de server", async () => {
      await fillPasswords(NEW_PASSWORD, NEW_PASSWORD);
      fetch.mockResolvedValueOnce({ success: true });

      await submit();

      expect(fetch).toHaveBeenCalledWith("/api/auth/reset-password/confirm", {
        method: "POST",
        body: { token: RESET_TOKEN, password: NEW_PASSWORD },
      });
    });

    it("stuurt na het instellen door naar de inlogpagina", async () => {
      await fillPasswords(NEW_PASSWORD, NEW_PASSWORD);
      fetch.mockResolvedValueOnce({ success: true });

      await submit();

      expect(navigate).toHaveBeenCalledWith("/login?reset=success");
    });

    it("meldt een ongeldige of verlopen link", async () => {
      await fillPasswords(NEW_PASSWORD, NEW_PASSWORD);
      fetch.mockRejectedValueOnce(new Error("expired"));

      await submit();

      expect(wrapper.text()).toContain("De link is ongeldig of verlopen");
    });
  });
});
