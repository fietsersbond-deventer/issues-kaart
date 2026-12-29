import { readFileSync } from "node:fs";
import Ajv from "ajv";
import type { MapLayer } from "~~/shared/types/MapLayer";
import defaultMapLayers from "~~/shared/mapLayers.json";
import schema from "~~/shared/mapLayers.schema.json";

/** De fouten in een lijst met kaartlagen; leeg als de lijst klopt. */
export function mapLayersErrors(config: unknown): string[] {
  const validate = new Ajv({
    allErrors: true,
    discriminator: true,
    allowUnionTypes: true,
  }).compile<{ layers: MapLayer[] }>(schema);

  if (!validate(config)) {
    return validate.errors!.map(({ instancePath, message, params }) => {
      const property = params.additionalProperty;
      return `${instancePath || "/"} ${message}${property ? `: ${property}` : ""}`;
    });
  }

  const labels = config.layers.map(({ label }) => label);
  return labels
    .filter((label, index) => labels.indexOf(label) !== index)
    .map((label) => `/layers label komt vaker voor: ${label}`);
}

/** De lagen uit het bestand van de afdeling; zonder pad de standaardlagen. */
export function readMapLayers(path?: string): MapLayer[] {
  if (!path) return defaultMapLayers.layers as MapLayer[];

  let config;
  try {
    config = JSON.parse(readFileSync(path, "utf8"));
  } catch (cause) {
    throw new Error(`[kaartlagen] Kan ${path} niet lezen: ${cause}`, { cause });
  }
  const errors = mapLayersErrors(config);
  if (errors.length) {
    throw new Error(`[kaartlagen] ${path} is ongeldig:\n${errors.join("\n")}`);
  }
  return config.layers;
}

/**
 * Leest de kaartlagen één keer bij het starten; bij een fout start de server
 * niet. Elke pagina krijgt de lagen mee in de publieke runtimeconfig.
 */
export default defineNitroPlugin((nitroApp) => {
  const layers = readMapLayers(process.env.NUXT_MAP_LAYERS_PATH);
  nitroApp.hooks.hook("request", (event) => {
    useRuntimeConfig(event).public.map.layers = layers;
  });
});
