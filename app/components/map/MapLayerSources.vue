<template>
  <!-- Eén tile layer per bron; de volgende bron ligt over de vorige. -->
  <ol-tile-layer
    v-for="(source, index) in layer.sources"
    :key="index"
    :title="layer.label"
    :visible="visible"
  >
    <ol-source-xyz v-if="source.type === 'XYZ'" v-bind="source.options" />
    <ol-source-tile-wms
      v-else-if="source.type === 'TileWMS'"
      v-bind="source.options"
      :layers="source.options.params.LAYERS"
      :styles="source.options.params.STYLES"
    />
    <ol-source-wmts v-else styles="default" v-bind="source.options" />
  </ol-tile-layer>
</template>

<script setup lang="ts">
import OlTileLayer from "vue3-openlayers/layers/OlTileLayer";
import OlSourceTileWms from "vue3-openlayers/sources/OlSourceTileWMS";
import OlSourceWmts from "vue3-openlayers/sources/OlSourceWMTS";
import OlSourceXyz from "vue3-openlayers/sources/OlSourceXYZ";
import type { MapLayer } from "~~/shared/types/MapLayer";
// Registreert EPSG:28992, zodat een bron die projectie bij naam kan noemen.
import "~/utils/rdProjection";

const { layer, visible = true } = defineProps<{
  layer: MapLayer;
  visible?: boolean;
}>();
</script>
