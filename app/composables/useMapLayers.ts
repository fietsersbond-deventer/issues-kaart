import type { MapLayer } from "~~/shared/types/MapLayer";

/** De achtergrondlagen van deze afdeling, uit server/plugins/map-layers.ts. */
export function useMapLayers() {
  return useRuntimeConfig().public.map.layers as MapLayer[];
}
