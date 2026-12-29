import GeoJSON from "ol/format/GeoJSON";
import { fromLonLat } from "ol/proj";

/**
 * Rekent om tussen GeoJSON (lengte- en breedtegraad) en de kaart (Web Mercator),
 * in beide richtingen.
 */
export const mapGeoJson = new GeoJSON({
  dataProjection: "EPSG:4326",
  featureProjection: "EPSG:3857",
});

type Coordinates = number[] | Coordinates[];

/** Rekent de coördinaten van een punt, lijn of vlak om, punt voor punt. */
export function toMapCoordinates(coordinates: Coordinates): Coordinates {
  return typeof coordinates[0] === "number"
    ? fromLonLat(coordinates as number[])
    : (coordinates as Coordinates[]).map(toMapCoordinates);
}
