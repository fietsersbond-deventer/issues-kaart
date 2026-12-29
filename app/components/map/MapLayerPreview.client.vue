<template>
  <ol-map class="mini-map" :controls="[]">
    <ol-view
      :center="center"
      :zoom="zoom - 3"
      :rotation="rotation"
      projection="EPSG:3857"
    />
    <MapLayerSources :layer="layer" />
  </ol-map>
</template>

<script setup lang="ts">
import OlMap from "vue3-openlayers/map/OlMap";
import OlView from "vue3-openlayers/map/OlView";
import type { MapLayer } from "~~/shared/types/MapLayer";

defineProps<{
  layer: MapLayer;
  center: number[];
  zoom: number;
  rotation: number;
}>();
</script>
