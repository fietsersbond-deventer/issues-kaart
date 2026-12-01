<template>
  <div class="wrapper">
    <v-toolbar>
      <Toolbar>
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
          @click="showEditDialog = !showEditDialog"
        />
      </Toolbar>
    </v-toolbar>

    <div v-if="issue" class="pa-4">
      <EditForm v-model="issue" :is-new="true" @cancel="cancel" />

      <IssueEditDialog
        v-model:issue="issue"
        v-model:dialog="showEditDialog"
        :navigate-on-slug-change="true"
        :fullscreen="$vuetify.display.mobile"
        @save="showEditDialog = false"
        @cancel="cancel"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
definePageMeta({
  middleware: "sidebase-auth",
  auth: { unauthenticatedOnly: false, navigateUnauthenticatedTo: "/kaart" },
});

const { singular } = useIssueTerms();
useTitle(computed(() => `Nieuw ${singular.value}`));

const showEditDialog = ref(false);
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
