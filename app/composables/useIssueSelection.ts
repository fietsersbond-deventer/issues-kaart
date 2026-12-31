import { useSessionStorage } from "@vueuse/core";

/**
 * The issues selected in the list for a bulk action (editing, printing, deleting), and
 * whether the list is in selection mode. Kept in sessionStorage, so the selection
 * survives a reload and reaches the print page. Read after mounting, which keeps hydration consistent.
 */
export function useIssueSelection() {
  const isSelecting = useSessionStorage("issue-selecting", false, {
    initOnMounted: true,
  });
  const selectedIds = useSessionStorage<number[]>("issue-selected-ids", [], {
    initOnMounted: true,
  });

  function startSelecting() {
    isSelecting.value = true;
  }

  function stopSelecting() {
    isSelecting.value = false;
    selectedIds.value = [];
  }

  function toggleSelected(id: number) {
    selectedIds.value = selectedIds.value.includes(id)
      ? selectedIds.value.filter((selectedId) => selectedId !== id)
      : [...selectedIds.value, id];
  }

  /** Adds ids to the selection, e.g. all results of a search. */
  function addSelected(ids: number[]) {
    selectedIds.value = [...new Set([...selectedIds.value, ...ids])];
  }

  /** Removes ids from the selection, e.g. issues that were deleted. */
  function removeSelected(ids: number[]) {
    selectedIds.value = selectedIds.value.filter((id) => !ids.includes(id));
  }

  function clearSelected() {
    selectedIds.value = [];
  }

  return {
    isSelecting,
    selectedIds,
    startSelecting,
    stopSelecting,
    toggleSelected,
    addSelected,
    removeSelected,
    clearSelected,
  };
}
