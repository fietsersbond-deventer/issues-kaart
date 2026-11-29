<template>
  <ol-feature @click="onClick">
    <ol-geom-polygon :coordinates="transformedCoords">
      <ol-style :condition="true">
        <ol-style-stroke :color="color" :width="2" />
        <ol-style-fill :color="fillColor" />
      </ol-style>
    </ol-geom-polygon>
    <ol-overlay
      v-if="showTooltip"
      :position="tooltipPosition"
      :offset="[0, -10]"
    >
      <div class="tooltip">
        <slot name="tooltip" />
      </div>
    </ol-overlay>
  </ol-feature>
</template>

<script setup lang="ts">
import OlFeature from "vue3-openlayers/map/OlFeature";
import OlOverlay from "vue3-openlayers/map/OlOverlay";
import OlStyle from "vue3-openlayers/styles/OlStyle";
import OlStyleFill from "vue3-openlayers/styles/OlStyleFill";
import OlStyleStroke from "vue3-openlayers/styles/OlStyleStroke";
import OlGeomPolygon from "vue3-openlayers/geometries/OlGeomPolygon";
import { fromLonLat } from "ol/proj";

const { color, coordinates, selected } = defineProps<{
  coordinates: [number, number][][]; // Array of arrays of coordinates for polygon
  color: string;
  selected?: boolean;
}>();

const emit = defineEmits<{
  (e: "click"): void;
}>();

const showTooltip = ref(false);

// Transform coordinates to EPSG:3857
const transformedCoords = computed(() => {
  return coordinates.map((ring) => ring.map((coord) => fromLonLat(coord)));
});

// Calculate center of polygon for tooltip
const tooltipPosition = computed(() => {
  const coords = coordinates[0]; // Use first ring
  if (!coords?.length) {
    return fromLonLat([0, 0]);
  }

  const sumX = coords.reduce((sum, coord) => sum + coord[0], 0);
  const sumY = coords.reduce((sum, coord) => sum + coord[1], 0);
  const center: [number, number] = [sumX / coords.length, sumY / coords.length];
  return fromLonLat(center);
});

// Create semi-transparent fill color
const fillColor = computed(() => {
  // Add alpha channel to color
  const alpha = selected ? "80" : "40"; // 50% or 25% opacity
  return color + alpha;
});

function onClick() {
  emit("click");
}
</script>

<style scoped>
.tooltip {
  background: white;
  padding: 4px 8px;
  border-radius: 4px;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
  font-size: 14px;
  max-width: 200px;
  z-index: 1;
  pointer-events: none;
}
</style>
