<template>
  <ol-feature :properties="feature.properties">
    <component
      :is="geometryComponents[feature.type]"
      :coordinates="feature.coordinates"
    />
  </ol-feature>
</template>

<script setup lang="ts">
import OlFeature from "vue3-openlayers/map/OlFeature";
import OlGeomLineString from "vue3-openlayers/geometries/OlGeomLineString";
import OlGeomPoint from "vue3-openlayers/geometries/OlGeomPoint";
import OlGeomPolygon from "vue3-openlayers/geometries/OlGeomPolygon";
import type { Component } from "vue";
import type { MapIssue, NewIssue } from "~~/shared/types/Issue";
import { toMapCoordinates } from "~/utils/mapGeoJson";

/** Een onderwerp met een locatie: punt, lijn of vlak. */
const { issue } = defineProps<{ issue: MapIssue | NewIssue }>();

const geometryComponents: Record<string, Component> = {
  Point: OlGeomPoint,
  LineString: OlGeomLineString,
  Polygon: OlGeomPolygon,
};

// Eén computed: bij nieuwe eigenschappen wist OlFeature de vorm, en alleen nieuwe
// coördinaten zetten die terug. Ze moeten dus altijd samen vernieuwen.
const feature = computed(() => {
  const { geometry, ...properties } = issue;
  return {
    type: geometry!.type,
    properties,
    coordinates: toMapCoordinates(geometry!.coordinates),
  };
});
</script>
