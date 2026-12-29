<template>
  <v-dialog v-model="open" max-width="420px">
    <v-card>
      <v-card-title>{{ capitalPlural }} verwijderen</v-card-title>
      <v-card-text>
        Weet je zeker dat je {{ deletableIds.length }}
        {{ deletableIds.length === 1 ? singular : plural }} wilt verwijderen?
        <p v-if="skipped > 0" class="mt-2">
          {{ skipped }}
          {{ skipped === 1 ? `${singular} wordt` : `${plural} worden` }}
          door iemand anders bewerkt en
          {{ skipped === 1 ? "wordt" : "worden" }} overgeslagen.
        </p>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn
          color="error"
          :loading="deleting"
          :disabled="deletableIds.length === 0"
          @click="deleteIssues"
        >
          Verwijderen
        </v-btn>
        <v-btn :disabled="deleting" @click="open = false"> Annuleren </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
/**
 * Vraagt om bevestiging en verwijdert meerdere onderwerpen. Onderwerpen die
 * iemand anders bewerkt, blijven staan.
 */
const { issueIds } = defineProps<{ issueIds: number[] }>();
/** deleted: de id's die nu weg zijn, ook als ze al niet meer bestonden. */
const emit = defineEmits<{ deleted: [issueIds: number[]] }>();
const open = defineModel<boolean>("open", { required: true });

const { singular, plural, capitalPlural } = useIssueTerms();
const { getEditAvailability } = useIssueLocks();
const { removeMany } = useIssuesMethods();
const { showError } = useSnackbar();
const deleting = ref(false);

const deletableIds = computed(() =>
  issueIds.filter((id) => getEditAvailability(id).canEdit),
);
const skipped = computed(() => issueIds.length - deletableIds.value.length);

async function deleteIssues() {
  const ids = deletableIds.value;
  if (ids.length === 0) return;

  deleting.value = true;
  try {
    await removeMany(ids);
    open.value = false;
    emit("deleted", ids);
  } catch (error) {
    console.error("Failed to delete selected issues:", error);
    showError(`${capitalPlural.value} konden niet worden verwijderd`);
  } finally {
    deleting.value = false;
  }
}
</script>
