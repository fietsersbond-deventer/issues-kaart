<template>
  <v-layout class="desktop-layout">
    <v-main class="map-main">
      <Map class="fill-height">
        <template #bottom-left-controls="{ mapWidth }">
          <div
            class="map-menu-panel"
            :style="{ maxWidth: mapWidth ? `${mapWidth / 2}px` : undefined }"
          >
            <v-expansion-panels v-model="panel">
              <v-expansion-panel
                title="Legenda en kaartlagen"
                collapse-icon="mdi-chevron-down"
                expand-icon="mdi-chevron-up"
              >
                <v-expansion-panel-text>
                  <div class="map-menu-panel-text">
                    <MapLegend class="map-menu-panel-legend" />
                    <!-- Altijd zichtbaar onderaan -->
                    <MapLayerSwitcher
                      v-model="preferredLayer"
                      class="map-menu-panel-layers"
                    />
                  </div>
                </v-expansion-panel-text>
              </v-expansion-panel>
            </v-expansion-panels>
          </div>
        </template>
      </Map>
    </v-main>

    <v-navigation-drawer
      location="right"
      :width="drawerWidth"
      app
      disable-route-watcher
      persistent
    >
      <div class="navigation-content">
        <div class="main-content">
          <NuxtPage />
        </div>
      </div>
    </v-navigation-drawer>
  </v-layout>
</template>

<script setup lang="ts">
import { ref } from "vue";

// legend/layer panel is open by default on desktop
const panel = ref<number | undefined>(0);

const { preferredLayer } = useMapLayerPreference();

// De Vuetify-breedte is ook tijdens SSR bekend (client hints/cookie), zodat de
// drawer niet na hydration van breedte verandert.
const { width } = useVDisplay();
const drawerWidth = computed(() => Math.min(width.value * 0.5, 600));
</script>

<style scoped>
.desktop-layout {
  display: flex;
  flex-direction: row;
  height: 100%;
  position: relative;
  overflow: hidden;
}

.map-main {
  transition: width 0.3s ease;
}

/* Vaste breedte: lange namen in de legenda worden afgekapt. */
.map-menu-panel {
  width: 300px;
  background: white;
}

.map-menu-panel :deep(.v-expansion-panel-title) {
  padding-inline: 16px;
}

/* Smalle zijmarges, zodat namen in de legenda de ruimte krijgen */
.map-menu-panel :deep(.v-expansion-panel-text__wrapper) {
  padding: 0 4px;
}

/* Beperk de hoogte zodat de legenda scrolt in plaats van het paneel te laten groeien */
.map-menu-panel-text {
  display: flex;
  flex-direction: column;
  max-height: 60vh;
}

.map-menu-panel-legend {
  flex: 1 1 auto;
  min-height: 0;
}

/* Kaartlagen in een eigen vak, los van categorieën en tags */
.map-menu-panel-layers {
  flex-shrink: 0;
  margin: 0 -4px;
  padding: 12px 16px;
  background: #f6f6f2;
  border-top: 1px solid rgba(0, 0, 0, 0.08);
}

.map-menu-panel-layers :deep(.mini-maps) {
  background: transparent;
  box-shadow: none;
  padding: 0;
}
</style>
