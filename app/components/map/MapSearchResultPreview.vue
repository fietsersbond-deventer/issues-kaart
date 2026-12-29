<template>
  <div class="search-preview-map">
    <ol-map ref="mapRef" class="search-preview-ol-map" :controls="[]">
      <ol-view :center="center" :zoom="15" projection="EPSG:3857" />
      <ol-tile-layer>
        <ol-source-xyz :url="pdokBaseMapUrl('standaard')" />
      </ol-tile-layer>
      <ol-vector-layer :style="previewStyle">
        <ol-source-vector :features="features" />
      </ol-vector-layer>
    </ol-map>
  </div>
</template>

<script setup lang="ts">
import OlMap from "vue3-openlayers/map/OlMap";
import OlView from "vue3-openlayers/map/OlView";
import OlTileLayer from "vue3-openlayers/layers/OlTileLayer";
import OlVectorLayer from "vue3-openlayers/layers/OlVectorLayer";
import OlSourceVector from "vue3-openlayers/sources/OlSourceVector";
import OlSourceXyz from "vue3-openlayers/sources/OlSourceXYZ";
import type { Geometry } from "geojson";
import type OpenLayersMap from "ol/Map";
import { Feature } from "ol";
import Point from "ol/geom/Point";
import { fromLonLat } from "ol/proj";
import { Circle, Fill, Stroke, Style } from "ol/style";
import { mapGeoJson } from "~/utils/mapGeoJson";
import { pdokBaseMapUrl } from "~/utils/pdokBaseMapUrl";

const { boundingbox, geometry, lat, lon } = defineProps<{
  lat: number;
  lon: number;
  boundingbox?: { south: number; west: number; north: number; east: number };
  geometry?: Geometry;
}>();

const center = computed(() => fromLonLat([lon, lat]));

const hasAreaGeometry = computed(() => {
  const type = geometry?.type;
  return (
    type === "Polygon" ||
    type === "LineString" ||
    type === "MultiPolygon" ||
    type === "MultiLineString"
  );
});

// Zonder echte geometrie (bv. Photon, dat alleen punt + bbox levert) toch het
// gebied laten zien via een rechthoek, mits de bbox niet verwaarloosbaar klein is.
const MIN_BBOX_SPAN = 0.0005; // graden, ruwweg 50 meter
const hasUsableBbox = computed(() => {
  const b = boundingbox;
  return (
    !!b &&
    Math.abs(b.east - b.west) > MIN_BBOX_SPAN &&
    Math.abs(b.north - b.south) > MIN_BBOX_SPAN
  );
});

const isArea = computed(() => hasAreaGeometry.value || hasUsableBbox.value);

const features = computed(() => {
  if (hasAreaGeometry.value) {
    return mapGeoJson.readFeatures({
      type: "Feature",
      properties: {},
      geometry: geometry as Geometry,
    });
  }
  if (hasUsableBbox.value) {
    const { west, south, east, north } = boundingbox!;
    return mapGeoJson.readFeatures({
      type: "Feature",
      properties: {},
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [west, south],
            [east, south],
            [east, north],
            [west, north],
            [west, south],
          ],
        ],
      },
    });
  }
  return [new Feature({ geometry: new Point(center.value) })];
});

const previewStyle = new Style({
  image: new Circle({
    radius: 8,
    fill: new Fill({ color: "#2196F3" }),
    stroke: new Stroke({ color: "#fff", width: 2 }),
  }),
  stroke: new Stroke({ color: "#2196F3", width: 3 }),
  fill: new Fill({ color: "rgba(33, 150, 243, 0.15)" }),
});

const mapRef = useTemplateRef<{ map?: OpenLayersMap }>("mapRef");

function fitToTarget() {
  const map = mapRef.value?.map;
  const view = map?.getView();
  if (!map || !view) return;

  // De kaart is net gemount in een nieuw, vast formaat; zonder dit blijft OL uitgaan van maat 0.
  map.updateSize();

  if (isArea.value) {
    const extent = features.value[0]?.getGeometry()?.getExtent();
    if (extent) view.fit(extent, { padding: [20, 20, 20, 20], maxZoom: 15 });
  } else {
    view.setCenter(center.value);
    view.setZoom(14);
  }
}

onMounted(() => nextTick(fitToTarget));
watch(
  () => [lat, lon, geometry, boundingbox],
  () => nextTick(fitToTarget),
);
</script>

<style scoped>
.search-preview-map {
  width: 300px;
  height: 300px;
  border-radius: 8px;
  overflow: hidden;
  border: 1px solid rgba(0, 0, 0, 0.1);
  box-shadow: 4px 4px 4px rgba(0, 0, 0, 0.5);
  pointer-events: none;
}

.search-preview-ol-map {
  width: 100%;
  height: 100%;
}
</style>
