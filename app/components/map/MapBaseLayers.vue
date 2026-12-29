<template>
  <MapLayerSources
    v-for="layer in layers"
    :key="layer.label"
    :layer="layer"
    :visible="layer.label === preferredLayer"
  />
</template>

<script setup lang="ts">
const layers = useMapLayers();
const { preferredLayer } = useMapLayerPreference();
</script>
