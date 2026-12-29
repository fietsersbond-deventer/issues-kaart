<template>
  <v-dialog v-model="open" max-width="800px" scrollable>
    <v-card v-if="issue">
      <IssueEditForm :key="issue.id" v-model="issue" v-model:dialog="open" />
    </v-card>
    <v-card v-else>
      <v-card-text class="d-flex justify-center pa-8">
        <v-progress-circular indeterminate />
      </v-card-text>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
/**
 * Laadt een onderwerp en bewerkt het in een dialoog. Houdt het bewerkslot vast
 * zolang de dialoog open is.
 */
import type { Issue } from "~~/shared/types/Issue";

const { issueId } = defineProps<{ issueId: number | null }>();
const open = defineModel<boolean>("open", { required: true });

const { capitalSingular } = useIssueTerms();
const { canEdit } = useIssueEditAvailability(() => issueId);
const { get: getIssue } = useIssuesMethods();
const { showError } = useSnackbar();
useIssueEditLock(() => (open.value ? issueId : null));

const issue = ref<Issue | null>(null);

watch([open, () => issueId], async ([isOpen, id], _previous, onCleanup) => {
  if (!isOpen || id === null) return;

  // Een antwoord telt niet meer als de dialoog dicht is of een ander onderwerp toont.
  let isCurrent = true;
  onCleanup(() => {
    isCurrent = false;
  });

  issue.value = null;
  try {
    const loadedIssue = await getIssue(id);
    if (!isCurrent) return;
    // Tijdens het laden kan iemand anders het onderwerp hebben genomen.
    if (!canEdit.value) {
      open.value = false;
      showError(`${capitalSingular.value} wordt door iemand anders bewerkt`);
      return;
    }
    issue.value = loadedIssue;
  } catch (error) {
    console.error("Failed to load issue for editing:", error);
    if (!isCurrent) return;
    open.value = false;
    showError(
      `${capitalSingular.value} kon niet worden geladen om te bewerken`,
    );
  }
});
</script>
