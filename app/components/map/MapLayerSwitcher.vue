<template>
  <div class="layer-switcher">
    <!-- Eén achtergrond tegelijk; de overlays zijn los aan en uit te zetten. -->
    <div class="mini-maps">
      <MapLayerButton
        v-for="layer in layers"
        :key="layer.label"
        :layer="layer"
        :active="layer.label === selectedLayer"
        @select="selectedLayer = layer.label"
      />
    </div>
    <div v-if="overlays.length" class="mini-maps overlays">
      <MapLayerButton
        v-for="overlay in overlays"
        :key="`overlay-${overlay.label}`"
        :layer="overlay"
        :background="layers[0]"
        :active="activeOverlays.includes(overlay.label)"
        @select="toggleOverlay(overlay.label)"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
const selectedLayer = defineModel<string>();

const layers = useMapLayers();
const { overlays, activeOverlays } = useMapOverlays();

function toggleOverlay(label: string) {
  activeOverlays.value = activeOverlays.value.includes(label)
    ? activeOverlays.value.filter((active) => active !== label)
    : [...activeOverlays.value, label];
}
</script>

<style scoped>
.layer-switcher {
  background: white;
  padding: 4px;
  border-radius: 4px;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3);
}

.mini-maps {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

/* Bij veel overlays scrollen deze; een halve rij laat zien dat er meer is. */
.overlays {
  margin-top: 4px;
  padding-top: 4px;
  border-top: 1px solid rgba(0, 0, 0, 0.2);
  max-height: 194px;
  overflow-y: auto;
}
</style>
