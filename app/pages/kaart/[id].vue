<template>
  <div class="wrapper">
    <v-toolbar v-if="loggedIn">
      <MapToolbar>
        <template v-if="!isEditing">
          <v-btn v-if="!isConnected" variant="text" color="error" disabled>
            <v-icon>mdi-wifi-off</v-icon>
            <v-tooltip activator="parent" location="top">
              Verbinding verbroken - bewerken is niet mogelijk
            </v-tooltip>
          </v-btn>

          <v-btn
            v-else-if="isLockedByOther"
            :aria-label="`Bewerkt door ${isLockedByOther}`"
            variant="text"
            color="warning"
          >
            <v-icon>mdi-lock-outline</v-icon>
            <v-tooltip activator="parent" location="top">
              Dit issue wordt momenteel bewerkt door
              {{ isLockedByOther }}
            </v-tooltip>
          </v-btn>

          <v-btn
            v-else
            icon="mdi-pencil"
            variant="text"
            aria-label="Bewerken"
            :disabled="isOutdated"
            @click="safeToggleEditing()"
          />
        </template>
        <template v-else>
          <v-btn
            icon="mdi-pencil-remove"
            variant="text"
            aria-label="Bewerken annuleren"
            @click="safeToggleEditing()"
          />
          <v-btn
            icon="mdi-fullscreen"
            variant="text"
            aria-label="Volledig scherm bewerken"
            @click="showEditDialog = !showEditDialog"
          />
        </template>
      </MapToolbar>
    </v-toolbar>

    <v-alert v-if="loadError" type="error" class="ma-4">{{
      loadError
    }}</v-alert>
    <v-alert v-if="refreshFailed" type="warning" class="ma-4">
      De nieuwste versie kon niet worden geladen
      <v-btn variant="text" @click="refreshIssue()">Opnieuw proberen</v-btn>
    </v-alert>
    <div v-if="issue && isExistingIssue(issue)" class="pa-4">
      <IssueEditForm
        v-if="isEditing"
        v-model="issue"
        :is-new="false"
        @save="setEditing(false)"
        @cancel="setEditing(false)"
      />
      <IssueDetails v-else ref="descriptionRef" :issue="issue" />

      <IssueEditDialog
        v-model:issue="issue"
        v-model:dialog="showEditDialog"
        :navigate-on-slug-change="true"
        :fullscreen="$vuetify.display.mobile"
        @save="showEditDialog = false"
        @cancel="showEditDialog = false"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { isExistingIssue } from "~~/shared/types/Issue";

const route = useRoute("kaart-id");
const { id } = route.params;
const { loggedIn } = useUserSession();
const showEditDialog = ref(false);
const { isEditing, setEditing, toggleEditing } = useIsEditing();
const selectedIssue = useSelectedIssue();
const { issue, loadError, isOutdated, refreshFailed } =
  storeToRefs(selectedIssue);
const { refreshIssue } = selectedIssue;
const { isConnected, isLockedByOther, canEdit } = useIssueEditAvailability(
  computed(() => (isExistingIssue(issue.value) ? issue.value.id : null)),
);

// Safe toggle function that checks connection
function safeToggleEditing() {
  // Prevent starting edit mode when connection is unsafe or the issue is outdated
  if (!isEditing.value && (!canEdit.value || isOutdated.value)) {
    return;
  }
  toggleEditing();
}

const title = computed(() => issue.value?.title ?? "");
useTitle(title);
// Registreer de metadata tijdens setup, niet pas in een watcher na het laden.
// Alleen opgeslagen onderwerpen hebben een deelbare URL en afbeelding; concepten niet.
// De computed-bron volgt ook vervangingen door navigatie of WebSocket-berichten.
useIssueOpenGraph(
  computed(() => (isExistingIssue(issue.value) ? issue.value : null)),
);

if (!id || typeof id !== "string") {
  navigateTo("/kaart");
}

onUnmounted(() => {
  setEditing(false);
});
</script>

<style>
.wrapper {
  position: relative;
  width: 100%;
  min-height: 100%;
}

.ql-editor.viewer img {
  width: 100% !important;
  height: auto;
}

.desktop-layout .ql-editor.viewer img {
  cursor: pointer;
}
</style>
