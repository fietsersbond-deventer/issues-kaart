/**
 * De selectie van onderwerpen in de lijst voor bulkacties: alle resultaten van een
 * zoekvraag selecteren en de selectie afdrukken. Alleen voor wie is ingelogd.
 *
 * @param searchQuery zoekterm en filters van de huidige resultaten
 */
export function useListBulkActions(searchQuery: Ref<Record<string, string>>) {
  const { loggedIn } = useUserSession();
  const { showError } = useSnackbar();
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
    removeSelected,
  };
}
