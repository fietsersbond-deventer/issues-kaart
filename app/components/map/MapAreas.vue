<template>
  <div>
    <ol-vector-layer
      :display-in-layer-switcher="false"
      :z-index="1"
      class-name="area-layer"
      :style="areaStyle"
    >
      <ol-source-vector :features="features" />
    </ol-vector-layer>
    <ol-vector-layer
      :display-in-layer-switcher="false"
      :z-index="1"
      class-name="area-layer"
      :style="borderStyle"
    >
      <ol-source-vector :features="borderFeatures" />
    </ol-vector-layer>
    <MapAreaTooltip />
  </div>
</template>

<script setup lang="ts">
import OlVectorLayer from "vue3-openlayers/layers/OlVectorLayer";
import OlSourceVector from "vue3-openlayers/sources/OlSourceVector";
import type OlMap from "ol/Map";
import type { MapBrowserEvent } from "ol";
import type { FeatureLike } from "ol/Feature";
import { Fill, Stroke, Style } from "ol/style";
import { mapGeoJson } from "~/utils/mapGeoJson";
import gebieden from "~/assets/gebieden.geojson?raw";

const map: OlMap | undefined = inject("map");

const { hostname: currentHost, area: currentArea } = useCurrentArea();

const allFeatures = mapGeoJson.readFeatures(JSON.parse(gebieden));
const isCurrent = (f: FeatureLike) =>
  new URL(f.get("areaUrl")).hostname === currentHost;
const features = allFeatures.filter((f) => !isCurrent(f));

// Het eigen gebied krijgt alleen een grens: onderwerpen mogen er ook buiten
// liggen. "current" zorgt dat aanwijzen en klikken de grens overslaan.
const borderFeatures = currentArea ? mapGeoJson.readFeatures(currentArea) : [];
borderFeatures.forEach((f) => f.set("current", true));
// Lijnen over elkaar, van breed naar smal: zo loopt de grens zacht uit.
const borderStyles = [9, 6, 3].map(
  (width) =>
    new Style({
      stroke: new Stroke({ color: "rgba(71, 85, 105, 0.15)", width }),
    }),
);

// Als functie: de lijst rechtstreeks doorgeven geeft een fout bij het tekenen.
const borderStyle = () => borderStyles;

const normalStyle = new Style({
  stroke: new Stroke({ color: "#2563eb", width: 2, lineDash: [8, 6] }),
  fill: new Fill({ color: "rgba(37, 99, 235, 0.12)" }),
});
const hoverStyle = new Style({
  stroke: new Stroke({ color: "#1d4ed8", width: 3 }),
  fill: new Fill({ color: "rgba(37, 99, 235, 0.3)" }),
});

function areaStyle(feature: FeatureLike) {
  return feature.get("hover") ? hoverStyle : normalStyle;
}

function onPointerMove(evt: MapBrowserEvent) {
  const url = areaUrlAt(evt);
  for (const f of features) f.set("hover", f.get("areaUrl") === url);
}

function areaUrlAt(evt: MapBrowserEvent): string | undefined {
  const hits = (
    map?.getFeaturesAtPixel(evt.pixel, { hitTolerance: 3 }) ?? []
  ).filter((f) => !f.get("current"));
  // Issues take precedence over the area underneath them
  if (hits.some((f) => !f.get("areaUrl"))) return undefined;
  return hits.find((f) => f.get("areaUrl"))?.get("areaUrl");
}

function onClick(evt: MapBrowserEvent) {
  const url = areaUrlAt(evt);
  if (url) location.href = url;
}

onMounted(() => {
  map?.on("singleclick", onClick);
  map?.on("pointermove", onPointerMove);
});
onUnmounted(() => {
  map?.un("singleclick", onClick);
  map?.un("pointermove", onPointerMove);
});
</script>
