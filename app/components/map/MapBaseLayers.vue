<template>
  <ol-tile-layer
    ref="light"
    title="Licht"
    :visible="preferredLayer === 'Licht'"
    :base-layer="true"
  >
    <!-- PDOK (Kadaster): geen partij buiten de EU bij het eerste bezoek. -->
    <ol-source-xyz
      :url="pdokBaseMapUrl('grijs')"
      attributions='&copy; <a href="https://www.kadaster.nl">Kadaster</a>'
    />
  </ol-tile-layer>

  <ol-tile-layer
    ref="fietskaart"
    title="Fiets"
    :visible="preferredLayer === 'Fiets'"
    :base-layer="true"
  >
    <ol-source-xyz
      url="https://a.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png"
      attributions='&copy; <a href="http://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="http://opencyclemap.org">OpenCycleMap</a>'
    />
  </ol-tile-layer>

  <ol-tile-layer
    ref="luchtfoto"
    title="Foto"
    :visible="preferredLayer === 'Foto'"
    :base-layer="true"
  >
    <ol-source-wmts
      url="https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0"
      matrix-set="EPSG:28992"
      layer="Actueel_ortho25"
      :projection="rdProjection"
      attributions='&copy; <a href="https://www.kadaster.nl">Kadaster</a>'
      format="image/png"
    />
  </ol-tile-layer>

  <ol-tile-layer
    ref="lufolabels"
    title="Straatnamen"
    :visible="preferredLayer === 'Foto'"
  >
    <ol-source-wmts
      ref="lufolabels-source"
      url="https://service.pdok.nl/kadaster/brt-achtergrondkaart/wmts/v2_0"
      matrix-set="EPSG:28992"
      layer="labels"
      :projection="rdProjection"
      format="image/png"
    />
  </ol-tile-layer>
</template>

<script setup lang="ts">
import OlTileLayer from "vue3-openlayers/layers/OlTileLayer";
import OlSourceWmts from "vue3-openlayers/sources/OlSourceWMTS";
import OlSourceXyz from "vue3-openlayers/sources/OlSourceXYZ";
import { pdokBaseMapUrl } from "~/utils/pdokBaseMapUrl";
import { rdProjection } from "~/utils/rdProjection";

// Layer preference management
const { preferredLayer, watchLayerVisibility } = useMapLayerPreference();

// Observe the base layer refs to remember the chosen background.
const luchtfoto = useTemplateRef("luchtfoto");
const light = useTemplateRef("light");
const fietskaart = useTemplateRef("fietskaart");

// Watch for layer visibility changes and update preferred layer
watchLayerVisibility(light, "Licht");
watchLayerVisibility(fietskaart, "Fiets");
watchLayerVisibility(luchtfoto, "Foto");
</script>
