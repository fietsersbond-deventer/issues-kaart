import { useSessionStorage } from "@vueuse/core";

/** De gekozen achtergrondlaag, onthouden zolang het tabblad open is. */
export function useMapLayerPreference() {
  const labels = useMapLayers().map(({ label }) => label);
  const stored = useSessionStorage("preferred-map-layer", "", {
    // De server kent de keuze niet; eerder lezen toont de knop verkeerd.
    initOnMounted: true,
  });

  const preferredLayer = computed({
    // De onthouden laag kan inmiddels uit de config verdwenen zijn.
    get: () => (labels.includes(stored.value) ? stored.value : labels[0]!),
    set: (label) => {
      stored.value = label;
    },
  });

  return { preferredLayer };
}
