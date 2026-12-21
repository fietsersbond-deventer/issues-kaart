<template>
  <ol-map class="mini-map" :controls="[]">
    <ol-view
      :center="center"
      :zoom="zoom - 3"
      :rotation="rotation"
      projection="EPSG:3857"
    />

    <!-- Light layer -->
    <ol-tile-layer v-if="name === 'Licht'" :visible="true">
      <ol-source-xyz
        url="https://service.pdok.nl/brt/achtergrondkaart/wmts/v2_0/grijs/EPSG:3857/{z}/{x}/{y}.png"
      />
    </ol-tile-layer>

    <!-- Cycle layer -->
    <ol-tile-layer v-if="name === 'Fiets'" :visible="true">
      <ol-source-xyz
        url="https://a.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png"
      />
    </ol-tile-layer>

    <!-- Photo layer -->
    <ol-tile-layer v-if="name === 'Foto'" :visible="true">
      <ol-source-tile-wms
        url="https://service.pdok.nl/hwh/luchtfotorgb/wms/v1_0"
        layers="Actueel_ortho25"
      />
    </ol-tile-layer>
  </ol-map>
</template>

<script setup lang="ts">
import OlMap from "vue3-openlayers/map/OlMap";
import OlView from "vue3-openlayers/map/OlView";
import OlTileLayer from "vue3-openlayers/layers/OlTileLayer";
import OlSourceTileWms from "vue3-openlayers/sources/OlSourceTileWMS";
import OlSourceXyz from "vue3-openlayers/sources/OlSourceXYZ";
defineProps<{
  name: string;
  center: number[];
  zoom: number;
  rotation: number;
}>();
</script>
