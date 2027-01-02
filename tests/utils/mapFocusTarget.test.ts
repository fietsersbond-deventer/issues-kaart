// Tests voor resolveFocusTarget en focusKey: wat de kaart in beeld brengt
// (het gekozen onderwerp, de onderwerpen van een filter of het hele gebied)
// en wanneer de kaart daarvoor moet verschuiven.
import { describe, expect, it } from "vitest";
import type { Geometry } from "geojson";
import {
  focusKey,
  resolveFocusTarget,
  type FocusInput,
  type FocusTarget,
} from "../../app/utils/mapFocusTarget";

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

/** Het gebied van deze instantie: [west, zuid, oost, noord]. */
const AREA_BBOX: [number, number, number, number] = [6, 52, 6.4, 52.4];

const point = (x: number, y: number): Geometry => ({
  type: "Point",
  coordinates: [x, y],
});

/** Geen onderwerp gekozen, geen filter actief. */
const nothingSelected: FocusInput = {
  prefer: "issue",
  areaBbox: AREA_BBOX,
  selectedId: null,
  issue: null,
  filterActive: false,
  selectedIssues: [],
};

const issue5 = { id: 5, geometry: point(6.1, 52.1) };

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("resolveFocusTarget", () => {
  it("toont het hele gebied zonder gekozen onderwerp of filter", () => {
    expect(resolveFocusTarget(nothingSelected)).toEqual({
      type: "area",
      bbox: AREA_BBOX,
    });
  });

  it("wacht zolang het onderwerp uit de URL nog niet geladen is", () => {
    // Onderwerp 5 is gekozen, maar het geladen onderwerp is nog nummer 4.
    expect(
      resolveFocusTarget({
        ...nothingSelected,
        selectedId: 5,
        issue: { id: 4 },
      }),
    ).toBeUndefined();
  });

  it("toont het gekozen onderwerp", () => {
    const target = resolveFocusTarget({
      ...nothingSelected,
      selectedId: 5,
      issue: issue5,
    });
    expect(target).toMatchObject({ type: "issue", id: 5, isPoint: true });
  });

  it("toont bij een actief filter de bounding box om de gefilterde onderwerpen", () => {
    const target = resolveFocusTarget({
      ...nothingSelected,
      filterActive: true,
      selectedIssues: [
        { geometry: point(6.1, 52.1) },
        { geometry: point(6.2, 52.3) },
      ],
    });
    // De kleinste en grootste x en y van beide punten.
    expect(target).toEqual({ type: "filter", bbox: [6.1, 52.1, 6.2, 52.3] });
  });

  it("toont na een filterwijziging het filter, ook als er een onderwerp gekozen is", () => {
    const target = resolveFocusTarget({
      ...nothingSelected,
      prefer: "overview",
      selectedId: 5,
      issue: issue5,
      filterActive: true,
      selectedIssues: [{ geometry: point(6.2, 52.3) }],
    });
    expect(target?.type).toBe("filter");
  });

  it("toont als overzicht de bounding box om alle onderwerpen, ook buiten het gebied", () => {
    const target = resolveFocusTarget({
      ...nothingSelected,
      prefer: "overview",
      selectedId: 5,
      issue: issue5,
      selectedIssues: [issue5, { geometry: point(6.9, 52.3) }],
    });
    expect(target).toEqual({ type: "overview", bbox: [6.1, 52.1, 6.9, 52.3] });
  });

  it("toont als overzicht het hele gebied als er nog geen onderwerpen zijn", () => {
    expect(
      resolveFocusTarget({ ...nothingSelected, prefer: "overview" })?.type,
    ).toBe("area");
  });

  it("toont het hele gebied als het filter niets oplevert", () => {
    expect(
      resolveFocusTarget({ ...nothingSelected, filterActive: true })?.type,
    ).toBe("area");
  });
});

describe("focusKey", () => {
  const issueTarget: FocusTarget = {
    type: "issue",
    id: 1,
    bbox: AREA_BBOX,
    isPoint: false,
  };

  it("blijft gelijk voor hetzelfde onderwerp met dezelfde bounding box", () => {
    expect(focusKey(issueTarget)).toBe(focusKey({ ...issueTarget }));
  });

  it("verschilt per onderwerp, ook bij dezelfde bounding box", () => {
    expect(focusKey(issueTarget)).not.toBe(focusKey({ ...issueTarget, id: 2 }));
  });
});
