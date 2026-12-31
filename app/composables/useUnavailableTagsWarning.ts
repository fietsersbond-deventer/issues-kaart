/**
 * Tells the user that a tag from the URL is ignored: it was removed, or only
 * logged-in users can see it. The server does not reveal which of the two.
 */
export function useUnavailableTagsWarning() {
  const { hasUnavailableTags } = storeToRefs(useTagFilters());
  const { showPersistent, hide } = useSnackbar();

  // Only in the browser: the snackbar is shared between requests on the server.
  onMounted(() => {
    watch(
      hasUnavailableTags,
      (unavailable, wasUnavailable) => {
        if (unavailable) {
          showPersistent(
            "Niet alle filters zijn beschikbaar. Het resultaat kan afwijken.",
          );
        } else if (wasUnavailable) {
          hide();
        }
      },
      { immediate: true },
    );
  });
}
