// @vitest-environment jsdom
//
// Meldingen in app.vue. Echt: useSnackbar.
// Opzet: helpers/appShell.
import { describe, expect, it } from "vitest";
import { mount, flushPromises, type VueWrapper } from "@vue/test-utils";
import { setupAppShell, stubs } from "./helpers/appShell";

setupAppShell();

let wrapper: VueWrapper;

describe("meldingen in de app", () => {
  /** VAlert en VSnackbar onderscheidbaar, zodat de test ziet welke wordt gebruikt. */
  const appStubs = {
    ...stubs,
    VAlert: { template: '<div class="alert"><slot /></div>' },
    VSnackbar: { template: '<div class="snackbar"><slot /></div>' },
  };

  async function mountApp() {
    const App = (await import("../app/app.vue")).default;
    wrapper = mount(App, { global: { stubs: appStubs } });
  }

  async function snackbar() {
    const { useSnackbar } = await import("../app/composables/useSnackbar");
    return useSnackbar();
  }

  it("toont een blijvende melding als waarschuwing", async () => {
    (await snackbar()).showPersistent("Offline", "warning");

    await mountApp();

    expect(wrapper.get(".alert").text()).toBe("Offline");
  });

  it("toont een tijdelijke melding als snackbar", async () => {
    await mountApp();

    (await snackbar()).showMessage("Saved");
    await flushPromises();

    expect(wrapper.get(".snackbar").text()).toBe("Saved");
  });

  it("start de meldingen over gewijzigde onderwerpen", async () => {
    await mountApp();

    expect(globalThis.useIssueNotifications).toHaveBeenCalledTimes(1);
  });
});
