<template>
  <ol-map
    ref="mapRef"
    data-testid="issue-map"
    class="position-relative"
    :class="{ 'map-small': isMapSmall, 'map-very-small': isMapVerySmall }"
    :style="{ '--bottom-left-width': `${bottomLeftSize.width}px` }"
    :controls="[]"
  >
    <!-- The children below use the map provided by ol-map. -->
    <ol-view projection="EPSG:3857" />

    <MapControlContainer position="top-left">
      <slot name="top-left-controls" />
      <MapResetExtentControl @reset="resetToOriginalExtent" />
      <MapSearch v-if="!mobile" />
    </MapControlContainer>

    <MapFilterSummary />

    <MapControlContainer
      v-if="$slots['bottom-left-controls']"
      position="bottom-left"
    >
      <SizeCalculator v-model="bottomLeftSize">
        <slot name="bottom-left-controls" :map-width="mapWidth" />
      </SizeCalculator>
    </MapControlContainer>

    <!-- While drawing, hide the tooltip and stop clicks from selecting existing issues. -->
    <MapAddFeature ref="addFeature" />

    <!-- Add backgrounds first, then issues and area overlays.
         Layers with an explicit z-index can override this order. -->
    <MapBaseLayers />

    <MapIssueLayer
      ref="issueLayer"
      :issues="selectedIssues"
      :feature-style="style"
      :modify-enabled="modifyEnabled"
      :selected-features="selectedFeatures"
      :cluster-enabled="clusteringEnabled"
      :zoom="zoom"
      :editing="isEditing"
      @modifyend="onModifyEnd"
    />

    <MapAreas />

    <ol-attribution-control :collapsible="mobile" />

    <MapTooltips v-if="!mobile" :is-drawing />

    <!-- Selection stays last so the interaction order matches the original map.
         Areas handle their own clicks, so exclude them here. -->
    <ol-interaction-select
      v-if="!isDrawing"
      :condition="click"
      :hit-tolerance="mobile ? 15 : 5"
      :layers="isNotAreaLayer"
      :style
      @select="handleFeatureSelect"
    />
  </ol-map>
</template>

<script setup lang="ts">
import OlMap from "vue3-openlayers/map/OlMap";
import OlView from "vue3-openlayers/map/OlView";
import OlInteractionSelect from "vue3-openlayers/interactions/OlInteractionSelect";
import OlAttributionControl from "vue3-openlayers/controls/OlAttributionControl";
import type { Feature } from "ol";
import type { FeatureLike } from "ol/Feature";
import type MapIssueLayer from "./MapIssueLayer.vue";
import type MapAddFeature from "./MapAddFeature.vue";
import type { SelectEvent } from "ol/interaction/Select";
import type { Point } from "ol/geom";
import { click } from "ol/events/condition";
import { getClusterMapStyle, getIssueMapStyle } from "~/utils/issueMapStyle";
// This component puts the map together and connects it to the page layout.
// BaseLayers sets up the backgrounds; IssueLayer draws the issues and lets users
// reshape them. Selection, navigation and geometry updates are handled by
// useMapIssueInteractions. View tracking, resizing and fitting use the existing
// useMapView, useMapResize and useMapFocus composables.
defineOptions({ name: "IssueMap" });

// Desktop and mobile layouts pass their controls through these slots.
defineSlots<{
  "top-left-controls"?: () => unknown;
  "bottom-left-controls"?: (props: { mapWidth: number }) => unknown;
}>();
const emit = defineEmits<{ "feature-clicked": [] }>();
const issueLayer =
  useTemplateRef<InstanceType<typeof MapIssueLayer>>("issueLayer");
const addFeature =
  useTemplateRef<InstanceType<typeof MapAddFeature>>("addFeature");
const isDrawing = computed(() => addFeature.value?.isDrawing || false);
const { isEditing } = useIsEditing();
const { clusteringEnabled } = useRuntimeConfig().public.map;

const {
  selectedId,
  selectedIssues,
  selectedFeatures,
  modifyEnabled,
  isNotAreaLayer,
  onFeatureSelect,
  onModifyEnd,
} = useMapIssueInteractions(
  () => emit("feature-clicked"),
  computed(() => issueLayer.value?.source),
  isDrawing,
);

// BaseLayers and the layer picker read and write the same saved preference.
const { preferredLayer } = useMapLayerPreference();

// [top, right, bottom, left]
const currentPadding = ref<[number, number, number, number]>([100, 50, 50, 50]);

interface Size {
  width: number;
  height: number;
}
const bottomLeftSize = ref<Size>({ width: 0, height: 0 });

// Leave room for the controls when fitting the map: on the left for a tall panel,
// below for a wide one. A hidden panel reports zero, leaving only the normal margin.
watch(bottomLeftSize, ({ width, height }) => {
  if (width < height) {
    currentPadding.value = [100, 50, 50, width + 50];
  } else {
    currentPadding.value = [100, 50, height + 50, 50];
  }
  refit();
});

function resetToOriginalExtent() {
  refit({ overview: true, duration: 1000 });
}

const mapRef = useTemplateRef("mapRef");

const { mobile } = useVDisplay();

const { zoom } = useMapView(mapRef);

// Refit when the map container changes size, for example when the bottom sheet moves.
const { mapHeight, mapWidth } = useMapResize(mapRef);
const mapSize = computed<[number, number]>(() => [
  mapWidth.value,
  mapHeight.value,
]);

const { refit, focusCluster } = useMapFocus(mapRef, currentPadding, mapSize);

function handleFeatureSelect(event: SelectEvent) {
  const feature = event.selected[0];
  const members: Feature<Point>[] | undefined = feature?.get("features");
  if (!members) {
    onFeatureSelect(feature);
    return;
  }
  // OpenLayers creates transient cluster wrappers, so remove them from Select's
  // overlay before either navigating to the issue or fitting the cluster.
  event.target.getFeatures().clear();
  if (members.length > 1) focusCluster(members);
  else onFeatureSelect(members[0]);
}

// On mobile, hide controls as the bottom sheet leaves less room for the map.
const isMapVerySmall = computed(() => {
  if (mobile.value) {
    return mapHeight.value > 0 && mapHeight.value / window.innerHeight < 0.35;
  }
  return false;
});

const isMapSmall = computed(() => {
  if (mobile.value) {
    return mapHeight.value > 0 && mapHeight.value / window.innerHeight < 0.45;
  }
  return false;
});

// Use the same styling for the issue layer and the selection overlay.
// Read the current selection and zoom each time OpenLayers calls this function.
function style(feature: FeatureLike) {
  const members: Feature[] | undefined = feature.get("features");
  if (members && members.length > 1) {
    const color: string = members[0]?.get("category")?.color || "#2196F3";
    return getClusterMapStyle(members.length, color);
  }
  // A one-feature cluster keeps its original icon and selection styling.
  const original = members?.[0] ?? feature;
  const issue = selectedIssues.value.find(
    (issue) => issue.id === original.get("id"),
  );
  return getIssueMapStyle(
    original,
    issue,
    issue?.id === selectedId.value,
    zoom.value,
  );
}

// Parents can request a refit or change the background through this ref.
// Reset shows the overview; a normal refit follows the current focus target.
defineExpose({
  resetToOriginalExtent,
  refit,
  preferredLayer,
});
</script>

<style scoped>
/* Keep the credits readable next to the legend; they wrap when several layers are on. */
:deep(.ol-attribution.ol-uncollapsible) {
  max-width: calc(100% - var(--bottom-left-width) - 1.5em);
}
</style>
