<template>
  <ol-map class="mini-map" :controls="[]">
    <ol-view :center="center" :zoom="12" projection="EPSG:3857" />
    <MapLayerSources
      v-for="layer in layers"
      :key="layer.label"
      :layer="layer"
    />
  </ol-map>
</template>

<script setup lang="ts">
import { fromLonLat } from "ol/proj";
import OlMap from "vue3-openlayers/map/OlMap";
import OlView from "vue3-openlayers/map/OlView";
import type { MapLayer } from "~~/shared/types/MapLayer";

defineProps<{
  /** De lagen op het kaartje; de laatste ligt bovenop. */
  layers: MapLayer[];
}>();

// Een vaste plek en zoom: `cyclosm-lite` toont verder uitgezoomd niets, en zo
// haalt verschuiven van de kaart geen tegels voor de kaartjes op.
const { centerLon, centerLat } = useRuntimeConfig().public.map;
const center = fromLonLat([Number(centerLon), Number(centerLat)]);
</script>
