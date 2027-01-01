// Kaartbestanden, instellingen en afbeeldingen voor de importtests.
import sharp from "sharp";
import { vi } from "vitest";

import type { Feature, FeatureCollection, GeoJsonProperties } from "geojson";
import type { ImportSettings } from "../../shared/types/GeojsonImport";

/** Aantal categorieën dat `seed` aanmaakt: 1 "Routes" en 2 "Parking". */
export const SEEDED_CATEGORY_COUNT = 2;
export const ROUTES_CATEGORY_ID = 1;
export const PARKING_CATEGORY_ID = 2;

/** Een beschrijving met alleen het adres van een opgeslagen afbeelding. */
export const STORED_IMAGE_TAG = /^<img src="\/api\/images\/[0-9a-f]{64}" \/>$/;

/** Een geldig gevormde id van een afbeelding die niet (meer) bestaat. */
export const MISSING_IMAGE_ID = "00000000-0000-0000-0000-000000000000";

/** Opgeslagen afbeeldingen worden verkleind tot hoogstens zoveel pixels. */
export const MAX_IMAGE_DIMENSION = 1000;

export const settings = (
  overrides: Partial<ImportSettings> = {},
): ImportSettings => ({
  title: "Knelpunt",
  description: "Bron: test",
  fields: [],
  ...overrides,
});

/**
 * Drie objecten:
 * 1. "Brug", een punt met hoogte (3e coördinaat) en tekst met `<` en een regeleinde;
 * 2. een MultiLineString van twee lijnen zonder naam (soort "Route");
 * 3. een object zonder geometrie, dat nooit wordt geïmporteerd.
 */
export const collection = (): FeatureCollection => ({
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      properties: { naam: "Brug", soort: "Oversteek", info: "a < b\nregel 2" },
      geometry: { type: "Point", coordinates: [6.1, 52.2, 3] },
    },
    {
      type: "Feature",
      properties: { naam: "", soort: "Route", info: "" },
      geometry: {
        type: "MultiLineString",
        coordinates: [
          [
            [6, 52],
            [6.1, 52.1],
          ],
          [
            [6.2, 52.2],
            [6.3, 52.3],
          ],
        ],
      },
    },
    {
      type: "Feature",
      properties: { soort: "Oversteek" },
      geometry: null as never,
    },
  ],
});

/** Een punt in Deventer met deze gegevensvelden. */
export function point(properties: GeoJsonProperties): Feature {
  return {
    type: "Feature",
    properties,
    geometry: { type: "Point", coordinates: [6, 52] },
  };
}

export function featureCollection(...features: Feature[]): FeatureCollection {
  return { type: "FeatureCollection", features };
}

/** Een half doorzichtige rode PNG van deze afmetingen. */
export const png = (width = 10, height = 10) =>
  sharp({
    create: { width, height, channels: 4, background: "#ff000080" },
  })
    .png()
    .toBuffer();

/** Een HTTP-antwoord met dit inhoudstype; een getal geeft zoveel nulbytes. */
export function imageResponse(
  type = "image/png",
  bytes: number | Uint8Array = 3,
  status = 200,
) {
  const body = typeof bytes === "number" ? new Uint8Array(bytes) : bytes;
  return new Response(body as BodyInit, {
    status,
    headers: { "content-type": type },
  });
}

export function stubFetch(response: () => Response | Promise<Response>) {
  const fetchMock = vi.fn(async (_url: URL) => response());
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/**
 * Mock voor dns.lookup: hostnamen krijgen een openbaar adres, behalve
 * intern.test. Een IP-adres blijft zichzelf, zoals bij de echte lookup.
 */
export async function fakeLookup(host: string) {
  if (host === "intern.test") return [{ address: "10.0.0.5" }];
  return [{ address: host.endsWith(".test") ? "93.184.215.14" : host }];
}
