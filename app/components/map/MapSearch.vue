<template>
  <div class="search-control d-flex align-center">
    <v-btn icon size="small" title="Zoeken" @click="active = !active">
      <v-icon>mdi-magnify</v-icon>
    </v-btn>
    <v-expand-x-transition>
      <v-card v-show="active" flat class="search-card bg-surface-bright">
        <MapGazetteerSearch ref="gazetteer" v-model="location" />
      </v-card>
    </v-expand-x-transition>
  </div>
</template>

<script setup lang="ts">
import type OlMap from "ol/Map";
import { fromLonLat } from "ol/proj";

const active = ref(false);
const location = ref<SearchResult | undefined>();
const map = inject<OlMap>("map");
// Gekoppeld aan ref="gazetteer"; geeft alleen toegang tot wat MapGazetteerSearch
// via defineExpose aanbiedt. Het type is niet gecontroleerd tegen die component.
const gazetteer = useTemplateRef<{ focus: () => void }>("gazetteer");

// Geef het zoekveld focus bij uitklappen; wis de selectie bij dichtklappen.
// nextTick: pas na de hele render-flush heeft v-show het veld zichtbaar gemaakt;
// een verborgen element kan geen focus krijgen (flush: "post" is te vroeg).
watch(active, (isActive) => {
  if (isActive) void nextTick(() => gazetteer.value?.focus());
  else location.value = undefined;
});

watch(location, (selected) => {
  if (!selected) return;
  zoomToResult(selected);
  active.value = false;
});

function zoomToResult(result: SearchResult) {
  const view = map?.getView();
  if (!view) return;

  // Een vrijwel puntvormige bbox (bv. een exact adres) laten fitten levert een
  // onbruikbaar uitgezoomd resultaat op; behandel die dan gewoon als een punt.
  const MIN_BBOX_SPAN = 0.0005; // graden, ruwweg 50 meter
  const { boundingbox } = result;
  const hasUsableBbox =
    boundingbox &&
    Math.abs(boundingbox.east - boundingbox.west) > MIN_BBOX_SPAN &&
    Math.abs(boundingbox.north - boundingbox.south) > MIN_BBOX_SPAN;

  if (hasUsableBbox) {
    const { south, west, north, east } = boundingbox;
    view.fit(transformBboxToOpenLayers([west, south, east, north]), {
      padding: [50, 50, 50, 50],
      maxZoom: 18,
      duration: 500,
    });
  } else {
    view.animate({
      center: fromLonLat([result.lon, result.lat]),
      zoom: Math.max(view.getZoom() ?? 0, 17),
      duration: 500,
    });
  }
}
</script>

<style scoped>
.search-control {
  width: fit-content;
  max-width: 100%;
  min-height: 40px;
  border-radius: 90px;
  background: white;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3);
}

/* Krimpt mee met de kaartbreedte, die kleiner wordt door het zijpaneel.
   De marge houdt het zoekveld los van de ronde zoekknop. */
.search-card {
  width: 600px;
  margin-left: 4px;
  flex: 0 1 auto;
  min-width: 0;
}

/* Zonder verticale padding blijft de balk 40px hoog, net als de knop;
   anders zakt de knop bij uitklappen een paar pixels. */
.search-card :deep(> div) {
  padding-top: 0 !important;
  padding-bottom: 0 !important;
}
</style>
