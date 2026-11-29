<template>
  <ol-vector-layer :display-in-layer-switcher="false" :style="style">
    <ol-source-vector ref="issueSource">
      <ol-feature
        v-for="marker in markers"
        :key="`marker-${marker.issue.id}`"
        :properties="marker.properties"
      >
        <ol-geom-point :coordinates="marker.coordinates" />
      </ol-feature>

      <ol-feature
        v-for="line in lines"
        :key="`line-${line.issue.id}`"
        :properties="line.properties"
      >
        <ol-geom-line-string :coordinates="line.coordinates" />
      </ol-feature>

      <ol-feature
        v-for="polygon in polygons"
        :key="`polygon-${polygon.issue.id}`"
        :properties="polygon.properties"
      >
        <ol-geom-polygon :coordinates="polygon.coordinates" />
      </ol-feature>

      <!-- editor -->
      <ol-interaction-modify
        v-if="modifyEnabled"
        :features="selectedFeatures"
        @modifyend="emit('modifyend', $event)"
      />
    </ol-source-vector>
  </ol-vector-layer>

  <ol-vector-layer
    v-for="group in clusterGroups"
    :key="group.categoryId"
    :display-in-layer-switcher="false"
    :style="clusterStyle"
  >
    <ol-source-cluster>
      <ol-source-vector>
        <ol-feature
          v-for="marker in group.markers"
          :key="`cluster-marker-${marker.issue.id}`"
          :properties="marker.properties"
        >
          <ol-geom-point :coordinates="marker.coordinates" />
        </ol-feature>
      </ol-source-vector>
    </ol-source-cluster>
  </ol-vector-layer>
</template>

<script setup lang="ts">
import OlFeature from "vue3-openlayers/map/OlFeature";
import OlVectorLayer from "vue3-openlayers/layers/OlVectorLayer";
import OlSourceCluster from "vue3-openlayers/sources/OlSourceCluster";
import OlSourceVector from "vue3-openlayers/sources/OlSourceVector";
import OlGeomLineString from "vue3-openlayers/geometries/OlGeomLineString";
import OlGeomPoint from "vue3-openlayers/geometries/OlGeomPoint";
import OlGeomPolygon from "vue3-openlayers/geometries/OlGeomPolygon";
import OlInteractionModify from "vue3-openlayers/interactions/OlInteractionModify";
import type VectorSource from "ol/source/Vector";
import { watch } from "vue";
import type { MapIssue, NewIssue } from "~~/shared/types/Issue";
import type { Collection, Feature } from "ol";
import type { FeatureLike } from "ol/Feature";
import type { LineString, Point, Polygon } from "ol/geom";
import type { ModifyEvent } from "ol/interaction/Modify";
import type { Style } from "ol/style";
import {
  getFeatureProperties,
  toPointCoords,
  toLineCoords,
  toPolygonCoords,
} from "../../utils/issueMapGeometry";

const { clusterEnabled, editing, featureStyle, issues, zoom } = defineProps<{
  issues: (MapIssue | NewIssue)[];
  featureStyle: (feature: FeatureLike) => Style | Style[] | undefined;
  modifyEnabled: boolean;
  selectedFeatures: Collection<Feature<Point | LineString | Polygon>>;
  clusterEnabled?: boolean;
  zoom?: number;
  editing?: boolean;
}>();
const issueSource = useTemplateRef<{
  source: VectorSource<Feature<Point | LineString | Polygon>>;
}>("issueSource");
const source = computed(() => issueSource.value?.source);
defineExpose({ source });
// Keep the actual features visible when editing or when zoomed in far enough.
const clustering = computed(() =>
  Boolean(clusterEnabled && (zoom ?? 0) < 18 && !editing),
);
watch(clustering, () => source.value?.changed());

const emit = defineEmits<{ modifyend: [event: ModifyEvent] }>();

function style(feature: FeatureLike) {
  // The cluster layers render points while the original layer still renders
  // lines and polygons and remains the source for Modify.
  if (clustering.value && feature.getGeometry()?.getType() === "Point") return;
  return featureStyle(feature);
}

function clusterStyle(feature: FeatureLike) {
  return featureStyle(feature);
}

// Cache the derived properties and projected coordinates until the issues
// change. Creating new objects during each zoom update makes vue3-openlayers
// update every feature and forces the cluster sources to recompute.
const markers = computed(() => {
  return issues
    .filter((issue) => issue.geometry?.type === "Point")
    .map((issue) => ({
      issue,
      properties: getFeatureProperties(issue),
      coordinates: toPointCoords(issue),
    }));
});

// A cluster source groups by distance only, so each category needs its own
// source. Vue keeps these marker copies in step with the filtered issue data.
const clusterGroups = computed(() => {
  if (!clustering.value) return [];
  const groups = new Map<number | null, typeof markers.value>();
  for (const marker of markers.value) {
    const categoryId = marker.issue.legend_id ?? null;
    const entries = groups.get(categoryId) ?? [];
    entries.push(marker);
    groups.set(categoryId, entries);
  }
  return Array.from(groups, ([categoryId, entries]) => ({
    categoryId: categoryId ?? "none",
    markers: entries,
  }));
});

const polygons = computed(() => {
  return issues
    .filter((issue) => issue.geometry?.type === "Polygon")
    .map((issue) => ({
      issue,
      properties: getFeatureProperties(issue),
      coordinates: toPolygonCoords(issue),
    }));
});

const lines = computed(() => {
  return issues
    .filter((issue) => issue.geometry?.type === "LineString")
    .map((issue) => ({
      issue,
      properties: getFeatureProperties(issue),
      coordinates: toLineCoords(issue),
    }));
});
</script>
