/**
 * Handles notifications for issue mutations
 * - Editor gets snackbar with confirmation ("Opgeslagen", "Verwijderd")
 * - Others get alert with full info including who made the change
 */
export function useIssueNotifications() {
  const { showMessage, showPersistent } = useSnackbar();
  const { user, loggedIn } = useUserSession();
  const { singular, plural, capitalSingular } = useIssueTerms();

  /** Zonder `ownText` krijgt degene die de wijziging deed geen melding. */
  function notify(userId: number, otherText: string, ownText?: string) {
    if (Number(user.value?.id) !== userId) showPersistent(otherText, "info");
    else if (ownText) showMessage(ownText);
  }

  const unsubscribe = useRealtime().subscribe(({ type, payload }) => {
    if (!loggedIn.value) return;

    switch (type) {
      case "issue-created":
        notify(
          payload.createdByUserId,
          `${capitalSingular.value} "${payload.title}" aangemaakt door ${payload.createdBy}`,
          `${capitalSingular.value} aangemaakt`,
        );
        break;
      case "issue-modified":
        notify(
          payload.modifiedByUserId,
          `${capitalSingular.value} "${payload.title}" gewijzigd door ${payload.modifiedBy}`,
          "Opgeslagen",
        );
        break;
      case "issue-deleted":
        notify(
          payload.deletedByUserId,
          `${capitalSingular.value} "${payload.title}" verwijderd door ${payload.deletedBy}`,
          "Verwijderd",
        );
        break;
      case "issues-imported":
        // De importeur ziet de resultaatpagina.
        notify(
          payload.createdByUserId,
          `${payload.count} ${plural.value} geïmporteerd door ${payload.createdBy}`,
        );
        break;
      case "issues-modified": {
        const count = payload.ids.length;
        const text = `${count} ${count === 1 ? singular.value : plural.value} gewijzigd`;
        notify(
          payload.modifiedByUserId,
          `${text} door ${payload.modifiedBy}`,
          text,
        );
        break;
      }
      case "issues-deleted": {
        const count = payload.ids.length;
        const text = `${count} ${count === 1 ? singular.value : plural.value} verwijderd`;
        notify(
          payload.deletedByUserId,
          `${text} door ${payload.deletedBy}`,
          text,
        );
        break;
      }
    }
  });

  onUnmounted(unsubscribe);
}
