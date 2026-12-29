<template>
  <v-dialog
    v-model="isOpen"
    max-width="1200px"
    height="100%"
    scrollable
    :fullscreen="$vuetify.display.mobile"
  >
    <v-card>
      <v-card-actions>
        <v-spacer />
        <v-btn
          icon="mdi-fullscreen-exit"
          aria-label="Volledig scherm sluiten"
          @click="isOpen = false"
        />
      </v-card-actions>
      <v-card-text class="pa-0">
        <div ref="target" class="fullscreen-content" />
      </v-card-text>
    </v-card>
  </v-dialog>
  <Teleport :to="target ?? 'body'" :disabled="!isOpen || !target">
    <slot />
  </Teleport>
</template>

<script setup lang="ts">
/**
 * Toont de inhoud op de pagina zelf, of in een grote dialoog zolang isOpen waar
 * is. Op een smal scherm vult de dialoog het hele scherm.
 * De inhoud wordt verplaatst en niet opnieuw gemaakt: een formulier behoudt dus
 * de getypte tekst, de meldingen en de slugcontrole.
 */
const isOpen = defineModel<boolean>({ required: true });
const target = useTemplateRef("target");

// Anders opent de volgende keer bewerken meteen weer op volledig scherm.
onBeforeUnmount(() => {
  isOpen.value = false;
});
</script>

<style scoped>
/* De dialoog is er om ruim te kunnen schrijven. */
.fullscreen-content :deep(.ql-container) {
  height: 60vh;
}
</style>
