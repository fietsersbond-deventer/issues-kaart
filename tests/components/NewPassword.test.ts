// @vitest-environment jsdom
//
// NewPassword: nieuw wachtwoord met sterktecontrole. Mocks: Vuetify (een tekstveld is
// een <input>) en $fetch, de servercontrole van de sterkte.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import NewPassword from "../../app/components/NewPassword.vue";
import { Field, uiStubs } from "../helpers/ui";
import { vueGlobals } from "../helpers/vue";

/** Antwoord van de sterktecontrole voor een zwak wachtwoord. */
const weakPasswordCheck = {
  score: 1,
  isStrong: false,
  feedback: { warning: "Too simple", suggestions: ["Use more words"] },
};

const fetch = vi.fn();
let wrapper: VueWrapper;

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
  vi.stubGlobal("$fetch", fetch);
  vi.spyOn(console, "error").mockImplementation(() => {});
  fetch.mockReset();
});

afterEach(() => {
  wrapper.unmount();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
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
