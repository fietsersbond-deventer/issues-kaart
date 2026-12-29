<template>
  <v-dialog v-model="open" max-width="420px">
    <v-card>
      <v-card-title>{{ capitalSingular }} verwijderen</v-card-title>
      <v-card-text>
        Weet je zeker dat je "{{ issue?.title }}" wilt verwijderen?
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn
          color="error"
          :loading="deleting"
          :disabled="!issue || !canEdit"
          @click="deleteIssue"
        >
          Verwijderen
        </v-btn>
        <v-btn :disabled="deleting" @click="open = false"> Annuleren </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
/** Vraagt om bevestiging en verwijdert één onderwerp. */
import type { Issue } from "~~/shared/types/Issue";

const { issue } = defineProps<{ issue: Pick<Issue, "id" | "title"> | null }>();
const emit = defineEmits<{ deleted: [] }>();
const open = defineModel<boolean>("open", { required: true });

const { capitalSingular } = useIssueTerms();
const { canEdit } = useIssueEditAvailability(() => issue?.id);
const { remove } = useIssuesMethods();
const { showError } = useSnackbar();
const { trackEvent } = useMatomoTracking();
const { user } = useUserSession();
const deleting = ref(false);

async function deleteIssue() {
  if (!issue || !canEdit.value) return;

  const { id, title } = issue;
  deleting.value = true;
  try {
    await remove(id);
    const name = user.value?.name || "anonymous";
    trackEvent("Issue", "Deleted", `Issue #${id} by ${name}: ${title}`);
    open.value = false;
    emit("deleted");
  } catch (error) {
    console.error("Failed to delete issue:", error);
    showError(`${capitalSingular.value} kon niet worden verwijderd`);
  } finally {
    deleting.value = false;
  }
}
</script>
