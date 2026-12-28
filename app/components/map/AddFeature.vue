<template>
  <ol-interaction-draw v-if="isDrawing" :type="drawType" @drawend="onDrawEnd" />
</template>

<script setup lang="ts">
import OlInteractionDraw from "vue3-openlayers/interactions/OlInteractionDraw";
import type { DrawEvent } from "ol/interaction/Draw";
import type { Feature } from "ol";
import type { Point, LineString, Polygon } from "ol/geom";
import { GeoJSON } from "ol/format";

const eventBus = useMapEventBus().inject();
if (!eventBus) throw new Error("No eventBus provided yet");

const isDrawing = ref(false);
type DrawType = "Point" | "LineString" | "Polygon";
const drawType = ref<DrawType>("Point");

const { issue } = storeToRefs(useSelectedIssue());

function startDrawing(type: DrawType) {
  drawType.value = type;
  isDrawing.value = true;
}

function onDrawEnd(event: DrawEvent) {
  isDrawing.value = false;
  const drawnFeature = event.feature as Feature<Point | LineString | Polygon>;
  const writer = new GeoJSON();
  const geoJSON = writer.writeFeatureObject(drawnFeature, {
    dataProjection: "EPSG:4326",
    featureProjection: "EPSG:3857",
  });
  if (!issue.value) {
    console.warn("No issue selected to update geometry");
    return;
  }
  issue.value.geometry = geoJSON.geometry as Issue["geometry"];
}

eventBus.on("startPoint", () => startDrawing("Point"));
eventBus.on("startLine", () => startDrawing("LineString"));
eventBus.on("startPolygon", () => startDrawing("Polygon"));
eventBus.on("clearFeature", () => {
  isDrawing.value = false;
  drawType.value = "Point"; // Reset to default
});

defineExpose({
  isDrawing,
});
</script>
