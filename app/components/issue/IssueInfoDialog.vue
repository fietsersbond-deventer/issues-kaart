<template>
  <v-dialog v-model="open" max-width="420px">
    <v-card>
      <v-card-title>Laatst aangepast</v-card-title>
      <v-card-text>
        <v-progress-circular v-if="!lastUpdate" indeterminate size="20" />
        <template v-else>
          <div>{{ lastUpdate.updated_by_name || "Niet geregistreerd" }}</div>
          <div class="text-medium-emphasis">
            {{ formatUpdatedAt(lastUpdate.updated_at) }}
          </div>
        </template>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn @click="open = false">Sluiten</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
/** Laadt en toont wie een onderwerp het laatst heeft gewijzigd, en wanneer. */
const { issueId } = defineProps<{ issueId: number | null }>();
const open = defineModel<boolean>("open", { required: true });

const { getUpdatedBy } = useIssuesMethods();
const { showError } = useSnackbar();

const lastUpdate = ref<Awaited<ReturnType<typeof getUpdatedBy>> | null>(null);

watch([open, () => issueId], async ([isOpen, id], _previous, onCleanup) => {
  if (!isOpen || id === null) return;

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

function formatUpdatedAt(value: string | null) {
  return (
    formatDbTimestamp(value, { dateStyle: "medium", timeStyle: "short" }) ||
    "Datum niet geregistreerd"
  );
}
</script>
