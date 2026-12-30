// @vitest-environment jsdom
//
// Onderwerpen selecteren in de lijst.
// Opzet: helpers/stateComposables.
import { beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { useIssueSelection } from "../../app/composables/useIssueSelection";
import {
  setupStateComposables,
  mountComposable,
} from "../helpers/stateComposables";

setupStateComposables();

describe("selectie van onderwerpen in de lijst", () => {
  const STORAGE_KEY = "issue-selected-ids";

  beforeEach(() => sessionStorage.clear());

  /** Een selectie in selectiemodus met de onderwerpen 3 en 2 gekozen. */
  async function selectionWith3And2() {
    const { value: selection, wrapper } =
      await mountComposable(useIssueSelection);
    selection.startSelecting();
    selection.addSelected([3, 2]);
    await nextTick();
    return { selection, wrapper };
  }

  it("staat bij de start niet in selectiemodus", async () => {
    const { value: selection } = await mountComposable(useIssueSelection);
    expect(selection.isSelecting.value).toBe(false);
  });

  it("een onderwerp aanklikken voegt het toe; nog eens klikken haalt het weg", async () => {
    const { value: selection } = await mountComposable(useIssueSelection);
    selection.toggleSelected(3);
    selection.toggleSelected(1);
    selection.toggleSelected(3);
    expect(selection.selectedIds.value).toEqual([1]);
  });

  it("addSelected voegt alleen nieuwe onderwerpen toe, achteraan", async () => {
    const { value: selection } = await mountComposable(useIssueSelection);
    selection.toggleSelected(3);
    selection.addSelected([1, 3, 2]);
    expect(selection.selectedIds.value).toEqual([3, 1, 2]);
  });

  it("bewaart de selectie in sessionStorage", async () => {
    await selectionWith3And2();
    expect(JSON.parse(sessionStorage.getItem(STORAGE_KEY)!)).toEqual([3, 2]);
  });

  it("een volgend component (bv. de printpagina) ziet dezelfde selectie", async () => {
    const { wrapper } = await selectionWith3And2();
    wrapper.unmount();

    const { value: printPage } = await mountComposable(useIssueSelection);

    expect(printPage.isSelecting.value).toBe(true);
    expect(printPage.selectedIds.value).toEqual([3, 2]);
  });

  it("removeSelected haalt onderwerpen weg en negeert onbekende", async () => {
    const { selection } = await selectionWith3And2();
    selection.removeSelected([3, 9]);
    expect(selection.selectedIds.value).toEqual([2]);
  });

  it("clearSelected maakt de selectie leeg", async () => {
    const { selection } = await selectionWith3And2();
    selection.clearSelected();
    expect(selection.selectedIds.value).toEqual([]);
  });

  it("stopSelecting verlaat de selectiemodus en wist de selectie", async () => {
    const { selection } = await selectionWith3And2();
    selection.stopSelecting();
    await nextTick();
    expect(selection.isSelecting.value).toBe(false);
    expect(selection.selectedIds.value).toEqual([]);
  });
});
