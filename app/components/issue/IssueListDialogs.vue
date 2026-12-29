<template>
  <IssueEditDialog
    v-model:dialog="editDialog"
    v-model:issue="issueToEdit"
    :loading="loadingEdit"
    @save="handleEditSaved"
    @cancel="editDialog = false"
  />

  <IssueDeleteDialog
    v-model="deleteDialog"
    :title="issueToDelete?.title ?? ''"
    :loading="deleting"
    :disabled="
      !issueToDelete ||
      !issueLocks.getEditAvailability(issueToDelete.id).canEdit
    "
    @confirm="deleteIssue"
  />

  <IssueInfoDialog
    v-model="infoDialog"
    :loading="loadingInfo"
    :updated-by-name="updatedByName"
    :updated-at="updatedAt"
  />

  <IssueCommentsDialog
    v-model="commentsDialog"
    :issue-id="issueForComments?.id ?? null"
    :title="issueForComments?.title"
  />
</template>

<script setup lang="ts">
/**
 * De dialogen voor acties op één onderwerp in de lijst: bewerken, verwijderen,
 * informatie over de laatste wijziging en opmerkingen. De lijst opent ze via de
 * functies in defineExpose.
 */
import type { Issue } from "~~/shared/types/Issue";
import type { IssueSearchItem } from "~~/shared/types/IssueSearch";

/** changed: een onderwerp is opgeslagen of verwijderd. */
const emit = defineEmits<{ changed: [] }>();

const { capitalSingular } = useIssueTerms();
const issueLocks = useIssueLocks();
const { get: getIssue, getUpdatedBy, remove: removeIssue } = useIssuesMethods();
const { showError } = useSnackbar();

const editDialog = ref(false);
const loadingEdit = ref(false);
const issueToEdit = ref<Issue | null>(null);
const activeEditLockId = ref<number | null>(null);
useIssueEditLock(
  computed(() => (editDialog.value ? activeEditLockId.value : null)),
);
const deleteDialog = ref(false);
const deleting = ref(false);
const issueToDelete = ref<IssueSearchItem | null>(null);
const infoDialog = ref(false);
const issueForInfo = ref<IssueSearchItem | null>(null);
const loadingInfo = ref(false);
const updatedByName = ref<string | null>(null);
const updatedAt = ref<string | null>(null);
const commentsDialog = ref(false);
const issueForComments = ref<IssueSearchItem | null>(null);

async function openEditDialog(item: IssueSearchItem) {
  if (!issueLocks.getEditAvailability(item.id).canEdit) return;

  activeEditLockId.value = item.id;
  issueToEdit.value = null;
  editDialog.value = true;
  loadingEdit.value = true;
  try {
    const issue = await getIssue(item.id);
    if (activeEditLockId.value === item.id) {
      // Tijdens het laden kan iemand anders het onderwerp hebben genomen.
      if (!issueLocks.getEditAvailability(item.id).canEdit) {
        editDialog.value = false;
        activeEditLockId.value = null;
        showError(`${capitalSingular.value} wordt door iemand anders bewerkt`);
        return;
      }
      issueToEdit.value = issue;
    }
  } catch (error) {
    console.error("Failed to load issue for editing:", error);
    editDialog.value = false;
    activeEditLockId.value = null;
    showError("Issue kon niet worden geladen om te bewerken");
  } finally {
    loadingEdit.value = false;
  }
}

watch(editDialog, (isOpen) => {
  if (!isOpen) activeEditLockId.value = null;
});

function handleEditSaved() {
  editDialog.value = false;
  emit("changed");
}

function confirmDelete(item: IssueSearchItem) {
  if (!issueLocks.getEditAvailability(item.id).canEdit) return;
  issueToDelete.value = item;
  deleteDialog.value = true;
}

async function deleteIssue() {
  if (
    !issueToDelete.value ||
    !issueLocks.getEditAvailability(issueToDelete.value.id).canEdit
  )
    return;

  deleting.value = true;
  try {
    await removeIssue(issueToDelete.value.id);
    deleteDialog.value = false;
    issueToDelete.value = null;
    emit("changed");
  } catch (error) {
    console.error("Failed to delete issue:", error);
    showError("Issue kon niet worden verwijderd");
  } finally {
    deleting.value = false;
  }
}

async function showIssueInfo(item: IssueSearchItem) {
  issueForInfo.value = item;
  updatedByName.value = null;
  updatedAt.value = null;
  infoDialog.value = true;
  loadingInfo.value = true;
  try {
    const result = await getUpdatedBy(item.id);
    if (issueForInfo.value?.id === item.id) {
      updatedByName.value = result.updated_by_name;
      updatedAt.value = result.updated_at;
    }
  } catch (error) {
    console.error("Failed to load issue update information:", error);
    infoDialog.value = false;
    showError("Informatie over het issue kon niet worden geladen");
  } finally {
    loadingInfo.value = false;
  }
}

function showComments(item: IssueSearchItem) {
  issueForComments.value = item;
  commentsDialog.value = true;
}

defineExpose({ openEditDialog, confirmDelete, showIssueInfo, showComments });
</script>
