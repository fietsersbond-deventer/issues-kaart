<template>
  <ol-vector-layer :display-in-layer-switcher="false" :style="style">
    <ol-source-vector ref="issueSource">
      <MapIssueFeature
        v-for="issue in issuesOnMap"
        :key="`${issue.geometry!.type}-${issue.id}`"
        :issue
      />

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
        <MapIssueFeature
          v-for="issue in group.issues"
          :key="`cluster-${issue.id}`"
          :issue
        />
      </ol-source-vector>
    </ol-source-cluster>
  </ol-vector-layer>
</template>

<script setup lang="ts">
import OlVectorLayer from "vue3-openlayers/layers/OlVectorLayer";
import OlSourceCluster from "vue3-openlayers/sources/OlSourceCluster";
import OlSourceVector from "vue3-openlayers/sources/OlSourceVector";
import OlInteractionModify from "vue3-openlayers/interactions/OlInteractionModify";
import type VectorSource from "ol/source/Vector";
import { watch } from "vue";
import type { MapIssue, NewIssue } from "~~/shared/types/Issue";
import type { Collection, Feature } from "ol";
import type { FeatureLike } from "ol/Feature";
import type { LineString, Point, Polygon } from "ol/geom";
import type { ModifyEvent } from "ol/interaction/Modify";
import type { Style } from "ol/style";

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

// The API also accepts other GeoJSON types; those cannot be drawn.
const issuesOnMap = computed(() =>
  issues.filter(({ geometry }) =>
    ["Point", "LineString", "Polygon"].includes(geometry?.type ?? ""),
  ),
);

// A cluster source groups by distance only, so each category needs its own
// source. Vue keeps these copies in step with the filtered issue data.
const clusterGroups = computed(() => {
  if (!clustering.value) return [];
  const groups = new Map<number | "none", (MapIssue | NewIssue)[]>();
  for (const issue of issuesOnMap.value) {
    if (issue.geometry!.type !== "Point") continue;
    const categoryId = issue.category_id ?? "none";
    const entries = groups.get(categoryId) ?? [];
    entries.push(issue);
    groups.set(categoryId, entries);
  }
  return Array.from(groups, ([categoryId, issues]) => ({ categoryId, issues }));
});
</script>
