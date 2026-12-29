import { toLonLat } from "ol/proj";
import { rdProjection } from "./rdProjection";

// Ruwe begrenzing van Nederland, ruim genoeg om coördinaten te herkennen.
const RD_BOUNDS = { minX: 0, maxX: 280000, minY: 300000, maxY: 625000 };
const WGS84_BOUNDS = { minLat: 50, maxLat: 54, minLon: 2, maxLon: 8 };

function parseCoordinatePair(value: string): [number, number] | undefined {
  const match = value
    .trim()
    .match(/^(-?\d+(?:[.,]\d+)?)\s*[,;\s]\s*(-?\d+(?:[.,]\d+)?)$/);
  if (!match) return undefined;

  const a = parseFloat(match[1]!.replace(",", "."));
  const b = parseFloat(match[2]!.replace(",", "."));
  if (Number.isNaN(a) || Number.isNaN(b)) return undefined;

  return [a, b];
}

function toSearchResult(lon: number, lat: number): SearchResult {
  return {
    id: `coord-${lon}-${lat}`,
    label: `${lat.toFixed(5)}, ${lon.toFixed(5)}`,
    lat,
    lon,
    type: "coordinate",
  };
}

/**
 * Herkent of de zoekterm direct een coördinatenpaar is (WGS84 lat/lon of
 * Rijksdriehoek x/y) en levert dan meteen een resultaat, zonder de
 * zoekprovider aan te roepen.
 */
export function tryCoordinateProviders(
  value: string,
): SearchResult[] | undefined {
  const pair = parseCoordinatePair(value);
  if (!pair) return undefined;

  const [first, second] = pair;

  if (
    first >= WGS84_BOUNDS.minLat &&
    first <= WGS84_BOUNDS.maxLat &&
    second >= WGS84_BOUNDS.minLon &&
    second <= WGS84_BOUNDS.maxLon
  ) {
    return [toSearchResult(second, first)];
  }

  if (
    first >= RD_BOUNDS.minX &&
    first <= RD_BOUNDS.maxX &&
    second >= RD_BOUNDS.minY &&
    second <= RD_BOUNDS.maxY
  ) {
    const [lon, lat] = toLonLat(pair, rdProjection);
    return [toSearchResult(lon!, lat!)];
  }

  return undefined;
}
