import { useSessionStorage } from "@vueuse/core";
import type { MapLayer } from "~~/shared/types/MapLayer";

/** De lagen die over de achtergrond kunnen, en de labels van de lagen die aan staan. */
export function useMapOverlays() {
  const overlays = useRuntimeConfig().public.map.overlays as MapLayer[];
  const activeOverlays = useSessionStorage<string[]>("map-overlays", [], {
    // De server kent de keuze niet; eerder lezen toont de knop verkeerd.
    initOnMounted: true,
  });

  return { overlays, activeOverlays };
}
