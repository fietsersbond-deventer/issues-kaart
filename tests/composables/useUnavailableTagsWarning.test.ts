// @vitest-environment jsdom
//
// De melding dat een tag uit de URL wordt genegeerd.
// Opzet: helpers/stateComposables.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";
import { useUnavailableTagsWarning } from "../../app/composables/useUnavailableTagsWarning";
import {
  mountComposable,
  setupStateComposables,
} from "../helpers/stateComposables";

setupStateComposables();

describe("melding over een genegeerde tag", () => {
  const hasUnavailableTags = ref(false);
  const showPersistent = vi.fn();
  const hide = vi.fn();

  beforeEach(() => {
    hasUnavailableTags.value = false;
    showPersistent.mockClear();
    hide.mockClear();
    vi.stubGlobal("storeToRefs", (value: unknown) => value);
    vi.stubGlobal("useTagFilters", () => ({ hasUnavailableTags }));
    vi.stubGlobal("useSnackbar", () => ({ showPersistent, hide }));
  });

  it("verschijnt niet als alle tags bekend zijn", async () => {
    await mountComposable(useUnavailableTagsWarning);

    expect(showPersistent).not.toHaveBeenCalled();
  });

  it("verschijnt bij het openen van een link met een onbekende tag", async () => {
    hasUnavailableTags.value = true;

    await mountComposable(useUnavailableTagsWarning);

    expect(showPersistent).toHaveBeenCalledOnce();
  });

  it("verschijnt als een tag uit het filter later verdwijnt", async () => {
    await mountComposable(useUnavailableTagsWarning);

    hasUnavailableTags.value = true;
    await nextTick();

    expect(showPersistent).toHaveBeenCalledOnce();
  });

  it("verdwijnt als het filter weer klopt", async () => {
    hasUnavailableTags.value = true;
    await mountComposable(useUnavailableTagsWarning);

    hasUnavailableTags.value = false;
    await nextTick();

    expect(hide).toHaveBeenCalledOnce();
  });
});
