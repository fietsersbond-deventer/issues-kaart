const WARNING =
  "Niet alle filters zijn beschikbaar. Het resultaat kan afwijken.";

/**
 * Tells the user that a tag from the URL is ignored: it was removed, or only
 * logged-in users can see it. The server does not reveal which of the two.
 */
export function useUnavailableTagsWarning() {
  const { hasUnavailableTags } = storeToRefs(useTagFilters());
  const { snackbar, showPersistent, hide } = useSnackbar();

  /** Leaves a message that has replaced the warning alone. */
  function hideWarning() {
    if (snackbar.value.text === WARNING) hide();
  }

  // Only in the browser: the snackbar is shared between requests on the server.
  onMounted(() => {
    watch(
      hasUnavailableTags,
      (unavailable) => {
        if (unavailable) showPersistent(WARNING);
        else hideWarning();
      },
      { immediate: true },
    );
  });
  onBeforeUnmount(hideWarning);
}
