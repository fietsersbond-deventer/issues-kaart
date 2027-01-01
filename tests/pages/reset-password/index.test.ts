// @vitest-environment jsdom
//
// Een herstellink aanvragen.
// Mocks: Vuetify (eenvoudige stubs uit helpers/ui), $fetch en navigateTo.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import RequestPage from "../../../app/pages/reset-password/index.vue";
import { vueGlobals } from "../../helpers/vue";
import { Field, Slot, uiStubs } from "../../helpers/ui";

const EMAIL = "user@example.test";

const RESET_TOKEN = "reset-token";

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

function mountPage(page: typeof RequestPage) {
  wrapper = mount(page, { global: { stubs } });
  return wrapper;
}

async function submit() {
  await wrapper.get("form").trigger("submit");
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
