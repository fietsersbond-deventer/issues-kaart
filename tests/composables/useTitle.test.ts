// @vitest-environment jsdom
//
// De paginatitel. Mocks: useHead onthoudt alleen waarmee het werd aangeroepen.
// De module roept bij het laden al Vue- of Pinia-functies aan en wordt daarom
// pas na vueGlobals geïmporteerd.
// Opzet: helpers/stateComposables.
import { describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";
import { context, setupStateComposables } from "../helpers/stateComposables";

setupStateComposables();

describe("paginatitel", () => {
  async function setTitle(initial: string) {
    const head = vi.fn();
    vi.stubGlobal("useHead", head);
    vi.stubGlobal("useRuntimeConfig", () => ({
      public: { organization: { name: "Test Organization" } },
    }));
    const { useTitle } = await import("../../app/composables/useTitle");
    const title = ref(initial);
    const { currentTitle } = context.scope.run(() => useTitle(title))!;
    return { head, title, currentTitle };
  }

  it("zet de titel met de organisatienaam erachter", async () => {
    const { head, title } = await setTitle("Map");
    expect(head).toHaveBeenCalledWith({
      title,
      titleTemplate: "%s - Test Organization",
    });
  });

  it("volgt een gewijzigde titel", async () => {
    const { title, currentTitle } = await setTitle("Map");
    title.value = "Issue";
    await nextTick();
    expect(currentTitle.value).toBe("Issue");
  });

  it("behoudt de laatste niet-lege titel als de titel leeg wordt", async () => {
    const { title, currentTitle } = await setTitle("Issue");
    title.value = "";
    await nextTick();
    expect(currentTitle.value).toBe("Issue");
  });
});
