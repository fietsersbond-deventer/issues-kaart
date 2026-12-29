<template>
  <MapLayerSources
    v-for="layer in layers"
    :key="layer.label"
    :layer="layer"
    :visible="layer.label === preferredLayer"
  />
  <MapLayerSources
    v-for="overlay in overlays"
    :key="`overlay-${overlay.label}`"
    :layer="overlay"
    :visible="activeOverlays.includes(overlay.label)"
  />
</template>

<script setup lang="ts">
const layers = useMapLayers();
const { preferredLayer } = useMapLayerPreference();
const { overlays, activeOverlays } = useMapOverlays();
</script>
