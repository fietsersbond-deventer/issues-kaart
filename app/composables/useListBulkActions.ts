/**
 * Bulkacties op de geselecteerde onderwerpen in de lijst: alle resultaten van een
 * zoekvraag selecteren, afdrukken en verwijderen. Alleen voor wie is ingelogd.
 *
 * @param searchQuery zoekterm en filters van de huidige resultaten
 * @param refreshResults haalt de resultaten opnieuw op na verwijderen
 */
export function useListBulkActions(
  searchQuery: Ref<Record<string, string>>,
  refreshResults: () => Promise<void>,
) {
  const { capitalPlural } = useIssueTerms();
  const { loggedIn } = useUserSession();
  const { showError } = useSnackbar();
  const { removeMany: removeIssues } = useIssuesMethods();
  const issueLocks = useIssueLocks();
  const {
    isSelecting,
    selectedIds,
    startSelecting,
    stopSelecting,
    toggleSelected,
    addSelected,
    removeSelected,
    clearSelected,
  } = useIssueSelection();

  const isSelectingIssues = computed(() => loggedIn.value && isSelecting.value);
  const selectingAll = ref(false);

  async function selectAllResults() {
    selectingAll.value = true;
    try {
      const { ids } = await $fetch<{ ids: number[] }>("/api/issues/search", {
        query: { idsOnly: "1", ...searchQuery.value },
      });
      addSelected(ids);
    } catch (error) {
      console.error("Failed to select all results:", error);
      showError("Resultaten konden niet worden geselecteerd");
    } finally {
      selectingAll.value = false;
    }
  }

  function printSelection() {
    navigateTo("/lijst/afdrukken");
  }

  const bulkDeleteDialog = ref(false);
  const deletingSelection = ref(false);
  // Onderwerpen die iemand anders bewerkt, blijven staan.
  const deletableIds = computed(() =>
    selectedIds.value.filter(
      (id) => issueLocks.getEditAvailability(id).canEdit,
    ),
  );

  async function deleteSelection() {
    const ids = deletableIds.value;
    if (ids.length === 0) return;

    deletingSelection.value = true;
    try {
      const result = await removeIssues(ids);
      // Ook id's die niet meer bestonden, zijn nu weg.
      removeSelected(ids);
      bulkDeleteDialog.value = false;
      if (result.ids.length > 0) await refreshResults();
    } catch (error) {
      console.error("Failed to delete selected issues:", error);
      showError(`${capitalPlural.value} konden niet worden verwijderd`);
    } finally {
      deletingSelection.value = false;
    }
  }

  return {
    isSelectingIssues,
    selectedIds,
    startSelecting,
    stopSelecting,
    toggleSelected,
    clearSelected,
    selectingAll,
    selectAllResults,
    printSelection,
    bulkDeleteDialog,
    deletableIds,
    deletingSelection,
    deleteSelection,
  };
}
