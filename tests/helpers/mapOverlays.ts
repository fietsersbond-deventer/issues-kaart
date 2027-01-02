import type { MapLayer } from "../../shared/types/MapLayer.js";

/** Een verzonnen laag die over de achtergrond aan en uit kan. */
function overlay(label: string): MapLayer {
  return {
    label,
    sources: [
      {
        type: "XYZ",
        options: {
          url: `https://example.test/${label}/{z}/{x}/{y}.png`,
          attributions: `&copy; ${label} Voorbeeld`,
        },
      },
    ],
  };
}

/** Verzonnen extra lagen, los van de lagen in shared/mapLayers.json. */
export const testOverlays = [overlay("Bankjes"), overlay("Fietspompen")];
