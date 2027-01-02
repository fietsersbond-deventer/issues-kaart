// @vitest-environment jsdom
//
// De melding dat een tag uit de URL wordt genegeerd.
// Opzet: helpers/stateComposables. De snackbar is echt.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";
import { useUnavailableTagsWarning } from "../../app/composables/useUnavailableTagsWarning";
import {
  mountComposable,
  setupStateComposables,
} from "../helpers/stateComposables";

setupStateComposables();

describe("melding over een genegeerde tag", () => {
  const hasUnavailableTags = ref(false);
  let useSnackbar: typeof import("../../app/composables/useSnackbar").useSnackbar;
  let snackbar: ReturnType<typeof useSnackbar>["snackbar"];

  // useSnackbar roept `ref` al aan bij het laden, dus die moet er eerst zijn.
  beforeAll(async () => {
    vi.stubGlobal("ref", ref);
    ({ useSnackbar } = await import("../../app/composables/useSnackbar"));
    ({ snackbar } = useSnackbar());
  });

  beforeEach(() => {
    hasUnavailableTags.value = false;
    useSnackbar().hide();
    vi.stubGlobal("storeToRefs", (value: unknown) => value);
    vi.stubGlobal("useTagFilters", () => ({ hasUnavailableTags }));
    vi.stubGlobal("useSnackbar", useSnackbar);
  });

  it("verschijnt niet als alle tags bekend zijn", async () => {
    await mountComposable(useUnavailableTagsWarning);

    expect(snackbar.value.show).toBe(false);
  });

  it("verschijnt bij het openen van een link met een onbekende tag", async () => {
    hasUnavailableTags.value = true;

    await mountComposable(useUnavailableTagsWarning);

    expect(snackbar.value).toMatchObject({
      show: true,
      text: "Niet alle filters zijn beschikbaar. Het resultaat kan afwijken.",
    });
  });

  it("verschijnt als een tag uit het filter later verdwijnt", async () => {
    await mountComposable(useUnavailableTagsWarning);

    hasUnavailableTags.value = true;
    await nextTick();

    expect(snackbar.value.show).toBe(true);
  });

  it("verdwijnt als het filter weer klopt", async () => {
    hasUnavailableTags.value = true;
    await mountComposable(useUnavailableTagsWarning);

    hasUnavailableTags.value = false;
    await nextTick();

    expect(snackbar.value.show).toBe(false);
  });

  it("verdwijnt als je de pagina verlaat", async () => {
    hasUnavailableTags.value = true;
    const { wrapper } = await mountComposable(useUnavailableTagsWarning);

    wrapper.unmount();

    expect(snackbar.value.show).toBe(false);
  });

  it("laat een andere melding staan als je de pagina verlaat", async () => {
    hasUnavailableTags.value = true;
    const { wrapper } = await mountComposable(useUnavailableTagsWarning);
    useSnackbar().showSuccess("Opgeslagen");

    wrapper.unmount();

    expect(snackbar.value).toMatchObject({ show: true, text: "Opgeslagen" });
  });
});
