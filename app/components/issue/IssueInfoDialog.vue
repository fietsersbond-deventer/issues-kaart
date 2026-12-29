<template>
  <v-dialog v-model="open" max-width="420px">
    <v-card>
      <v-card-title>Informatie</v-card-title>
      <v-card-text v-if="issue">
        <div>Aangemaakt: {{ formatTimestamp(issue.created_at) }}</div>
        <v-progress-circular v-if="!lastUpdate" indeterminate size="20" />
        <div v-else-if="lastUpdate.updated_at">
          Laatst gewijzigd: {{ formatTimestamp(lastUpdate.updated_at) }}
          <template v-if="lastUpdate.updated_by_name">
            door {{ lastUpdate.updated_by_name }}
          </template>
        </div>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn @click="open = false">Sluiten</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
/**
 * Toont wanneer een onderwerp is aangemaakt, en wanneer en door wie het voor het
 * laatst is gewijzigd. Die laatste regel ontbreekt als dat niet is vastgelegd.
 */
import type { IssueSearchItem } from "~~/shared/types/IssueSearch";

const { issue } = defineProps<{
  issue: Pick<IssueSearchItem, "id" | "created_at"> | null;
}>();
const open = defineModel<boolean>("open", { required: true });

const { getUpdatedBy } = useIssuesMethods();
const { showError } = useSnackbar();

const lastUpdate = ref<Awaited<ReturnType<typeof getUpdatedBy>> | null>(null);

watch([open, () => issue?.id], async ([isOpen, id], _previous, onCleanup) => {
  if (!isOpen || id === undefined) return;

  // Een antwoord telt niet meer als de dialoog dicht is of een ander onderwerp toont.
  let isCurrent = true;
  onCleanup(() => {
    isCurrent = false;
  });

  lastUpdate.value = null;
  try {
    const result = await getUpdatedBy(id);
    if (isCurrent) lastUpdate.value = result;
  } catch (error) {
    console.error("Failed to load issue update information:", error);
    if (!isCurrent) return;
    open.value = false;
    showError("Informatie kon niet worden geladen");
  }
});

function formatTimestamp(value: string) {
  return formatDbTimestamp(value, { dateStyle: "medium", timeStyle: "short" });
}
</script>
