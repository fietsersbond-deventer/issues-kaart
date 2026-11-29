// Tests voor de omzetting van de GeoJSON-geometrie van een onderwerp
// (lengte/breedte, EPSG:4326) naar kaartcoördinaten in meters (Web Mercator,
// EPSG:3857) voor OpenLayers, en voor de eigenschappen van een kaartfeature.
import { describe, expect, it } from "vitest";
import type { Geometry } from "geojson";
import type { MapIssue, NewIssue } from "../shared/types/Issue";
import {
  getFeatureProperties,
  toPointCoords,
  toLineCoords,
  toPolygonCoords,
} from "../app/utils/issueMapGeometry";

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

/** Lengte 6, breedte 52 omgerekend naar Web Mercator (EPSG:3857), in meters. */
const LON6_LAT52_PROJECTED = [667916.9447596414, 6800125.454397307];

/** Teruggegeven coördinaten als het onderwerp geen geometrie van de gevraagde soort heeft. */
const POINT_FALLBACK = [0, 0];
const LINE_FALLBACK = [[0, 0]];
const POLYGON_FALLBACK = [[[0, 0]]];

const draft: NewIssue = { title: "Nieuw", description: "", tags: [] };

const withGeometry = (geometry: Geometry | null | undefined): NewIssue => ({
  ...draft,
  geometry,
});

// ---------------------------------------------------------------------------
// Hulpfuncties
// ---------------------------------------------------------------------------

/** Controleert dat een kaartcoördinaat lengte 6, breedte 52 is (op 6 decimalen). */
function expectLon6Lat52(coordinate: number[]) {
  expect(coordinate[0]).toBeCloseTo(LON6_LAT52_PROJECTED[0]!, 6);
  expect(coordinate[1]).toBeCloseTo(LON6_LAT52_PROJECTED[1]!, 6);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("toPointCoords", () => {
  const issue = withGeometry({ type: "Point", coordinates: [6, 52, 10] });

  it("rekent het punt om naar kaartcoördinaten", () => {
    expectLon6Lat52(toPointCoords(issue));
  });

  it("behoudt de hoogte", () => {
    expect(toPointCoords(issue)[2]).toBe(10);
  });

  it("wijzigt het onderwerp niet", () => {
    const before = structuredClone(issue);
    toPointCoords(issue);
    expect(issue).toEqual(before);
  });

  it.each([
    { geometry: undefined },
    { geometry: null },
    { geometry: { type: "LineString" as const, coordinates: [] } },
  ])("geeft [0, 0] bij geometrie $geometry", ({ geometry }) => {
    expect(toPointCoords(withGeometry(geometry))).toEqual(POINT_FALLBACK);
  });
});

describe("toLineCoords", () => {
  const issue = withGeometry({
    type: "LineString",
    coordinates: [
      [0, 0],
      [6, 52],
    ],
  });

  it("rekent elk punt van de lijn om, in dezelfde volgorde", () => {
    const [first, second] = toLineCoords(issue);
    // Lengte 0, breedte 0 is ook in Web Mercator de oorsprong.
    expect(first![0]).toBeCloseTo(0);
    expect(first![1]).toBeCloseTo(0);
    expectLon6Lat52(second!);
  });

  it("wijzigt het onderwerp niet", () => {
    const before = structuredClone(issue);
    toLineCoords(issue);
    expect(issue).toEqual(before);
  });

  it("geeft een lege lijst voor een lijn zonder punten", () => {
    expect(
      toLineCoords(withGeometry({ type: "LineString", coordinates: [] })),
    ).toEqual([]);
  });

  it.each([
    { geometry: undefined },
    { geometry: null },
    { geometry: { type: "Point" as const, coordinates: [6, 52] } },
  ])("geeft [[0, 0]] bij geometrie $geometry", ({ geometry }) => {
    expect(toLineCoords(withGeometry(geometry))).toEqual(LINE_FALLBACK);
  });
});

describe("toPolygonCoords", () => {
  // Een driehoek met een kleiner driehoekig gat; beide beginnen op [6, 52].
  const outerRing = [
    [6, 52],
    [6.1, 52],
    [6, 52.1],
    [6, 52],
  ];
  const hole = [
    [6, 52],
    [6.01, 52],
    [6, 52.01],
    [6, 52],
  ];
  const issue = withGeometry({
    type: "Polygon",
    coordinates: [outerRing, hole],
  });

  it("rekent de buitenring en het gat elk apart om", () => {
    const [projectedOuter, projectedHole] = toPolygonCoords(issue);
    expect(projectedOuter).toHaveLength(outerRing.length);
    expect(projectedHole).toHaveLength(hole.length);
    expectLon6Lat52(projectedOuter![0]!);
    expectLon6Lat52(projectedHole![0]!);
    expect(projectedOuter![1]).not.toEqual(projectedHole![1]);
  });

  it("houdt elke ring gesloten", () => {
    for (const ring of toPolygonCoords(issue)) {
      expect(ring.at(-1)).toEqual(ring[0]);
    }
  });

  it("wijzigt het onderwerp niet", () => {
    const before = structuredClone(issue);
    toPolygonCoords(issue);
    expect(issue).toEqual(before);
  });

  it("geeft een lege lijst voor een vlak zonder ringen", () => {
    expect(
      toPolygonCoords(withGeometry({ type: "Polygon", coordinates: [] })),
    ).toEqual([]);
  });

  it.each([
    { geometry: undefined },
    { geometry: null },
    { geometry: { type: "Point" as const, coordinates: [6, 52] } },
  ])("geeft [[[0, 0]]] bij geometrie $geometry", ({ geometry }) => {
    expect(toPolygonCoords(withGeometry(geometry))).toEqual(POLYGON_FALLBACK);
  });
});

describe("getFeatureProperties", () => {
  const propertiesWithoutGeometry: Omit<MapIssue, "geometry"> = {
    id: 7,
    title: "Onderwerp",
    tags: ["veilig"],
    imageUrl: "/foto.jpg",
    legend_id: 2,
    legend: {
      id: 2,
      name: "Categorie",
      color: "red",
      description: "",
      created_at: "2026-01-01",
    },
  };
  const issue: MapIssue = {
    ...propertiesWithoutGeometry,
    geometry: { type: "Point", coordinates: [6, 52] },
  };

  it("geeft alle eigenschappen behalve de geometrie", () => {
    expect(getFeatureProperties(issue)).toEqual(propertiesWithoutGeometry);
  });

  it("wijzigt het onderwerp niet", () => {
    const before = structuredClone(issue);
    getFeatureProperties(issue);
    expect(issue).toEqual(before);
  });

  it("geeft een nieuw onderwerp zonder geometrie ongewijzigd terug", () => {
    expect(getFeatureProperties(draft)).toEqual(draft);
  });
});
