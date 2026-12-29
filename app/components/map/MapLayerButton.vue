<template>
  <div
    class="mini-map-container"
    :class="{ active }"
    tabindex="0"
    role="button"
    :aria-pressed="active"
    :aria-label="`Kaartlaag ${layer.label}`"
    :title="layer.label"
    @click="emit('select')"
    @keydown.enter.prevent="emit('select')"
    @keydown.space.prevent="emit('select')"
  >
    <MapLayerPreview :layers="background ? [background, layer] : [layer]" />
    <div class="layer-label">{{ layer.label }}</div>
    <div v-if="layer.description" class="layer-description">
      <MapLegendDescription
        :name="layer.label"
        :description="layer.description"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import type { MapLayer } from "~~/shared/types/MapLayer";

defineProps<{
  layer: MapLayer;
  /** De achtergrond onder een overlay op het voorbeeldkaartje. */
  background?: MapLayer;
  active: boolean;
}>();
const emit = defineEmits<{ select: [] }>();
</script>

<style scoped>
.mini-map-container {
  position: relative;
  width: 72px;
  height: 72px;
  border: 2px solid transparent;
  border-radius: 2px;
  cursor: pointer;
  transition: all 0.2s;
  overflow: hidden;
}

.mini-map-container:hover {
  border-color: rgba(0, 0, 0, 0.2);
}

.mini-map-container:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: 2px;
}

.mini-map-container.active {
  border-color: rgb(var(--v-theme-primary));
  box-shadow: 0 0 0 1px rgb(var(--v-theme-primary));
}

.mini-map {
  width: 100%;
  height: 100%;
  pointer-events: none;
}

.mini-map :deep(.ol-viewport) {
  border-radius: 2px;
}

.mini-map :deep(.ol-overlaycontainer-stopevent) {
  display: none;
}

.layer-description {
  position: absolute;
  top: 1px;
  right: 1px;
  display: flex;
  background: rgba(255, 255, 255, 0.75);
  border-radius: 50%;
}

.layer-label {
  position: absolute;
  bottom: 2px;
  left: 0;
  right: 0;
  text-align: center;
  background: rgba(255, 255, 255, 0.75);
  color: #333;
  font-size: 10px;
  font-weight: 500;
  padding: 2px 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-shadow: 0 1px 2px rgba(255, 255, 255, 0.8);
}
</style>
