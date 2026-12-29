<template>
  <div class="wrapper">
    <v-toolbar>
      <MapToolbar>
        <v-btn
          icon="mdi-pencil-remove"
          variant="text"
          aria-label="Annuleren"
          @click="cancel"
        />
        <v-btn
          icon="mdi-fullscreen"
          variant="text"
          aria-label="Volledig scherm bewerken"
          @click="isFullscreen = true"
        />
      </MapToolbar>
    </v-toolbar>

    <div v-if="issue" class="pa-4">
      <IssueFullscreenDialog v-model="isFullscreen">
        <IssueEditForm v-model="issue" :is-new="true" @cancel="cancel" />
      </IssueFullscreenDialog>
    </div>
  </div>
</template>

<script setup lang="ts">
definePageMeta({
  middleware: "auth",
  navigateUnauthenticatedTo: "/kaart",
});

const { singular } = useIssueTerms();
useTitle(computed(() => `Nieuw ${singular.value}`));

const isFullscreen = ref(false);
const selectedIssueStore = useSelectedIssue();
selectedIssueStore.startNewIssue();
const { issue } = storeToRefs(selectedIssueStore);

function cancel() {
  return navigateTo("/kaart");
}
</script>

<style scoped>
.wrapper {
  position: relative;
  width: 100%;
  min-height: 100%;
}
</style>
