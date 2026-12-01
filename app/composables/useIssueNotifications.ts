/**
 * Handles notifications for issue mutations
 * - Editor gets snackbar with confirmation ("Opgeslagen", "Verwijderd")
 * - Others get alert with full info including who made the change
 */
export function useIssueNotifications() {
  const snackbar = useSharedSnackbar();
  const { status, data: authData } = useAuth();
  const isAuthenticated = computed(() => status.value === "authenticated");
  const ws = useRealtime();
  const { singular, plural, capitalSingular } = useIssueTerms();

  // Subscribe to WebSocket messages and show appropriate notifications
  const unsubscribe = ws.subscribe((parsed) => {
    if (!isAuthenticated.value) return;

    switch (parsed.type) {
      case "issue-created": {
        const payload = parsed.payload;
        const isOwnAction =
          Number(authData.value?.id) === payload.createdByUserId;

        if (isOwnAction) {
          // Short confirmation for editor
          snackbar.showMessage(`${capitalSingular.value} aangemaakt`);
        } else {
          // Full info for others
          snackbar.showPersistent(
            `${capitalSingular.value} "${payload.title}" aangemaakt door ${payload.createdBy}`,
            "info",
          );
        }
        break;
      }
      case "issue-modified": {
        const payload = parsed.payload;
        const isOwnAction =
          Number(authData.value?.id) === payload.modifiedByUserId;

        if (isOwnAction) {
          // Short confirmation for editor
          snackbar.showMessage("Opgeslagen");
        } else {
          // Full info for others
          snackbar.showPersistent(
            `${capitalSingular.value} "${payload.title}" gewijzigd door ${payload.modifiedBy}`,
            "info",
          );
        }
        break;
      }
      case "issues-imported": {
        const payload = parsed.payload;
        const isOwnAction =
          Number(authData.value?.id) === payload.createdByUserId;
        if (!isOwnAction) {
          snackbar.showPersistent(
            `${payload.count} ${plural.value} geïmporteerd door ${payload.createdBy}`,
            "info",
          );
        }
        break;
      }
      case "issues-deleted": {
        const payload = parsed.payload;
        const count = payload.ids.length;
        const isOwnAction =
          Number(authData.value?.id) === payload.deletedByUserId;
        if (isOwnAction) {
          snackbar.showMessage(
            `${count} ${count === 1 ? singular.value : plural.value} verwijderd`,
          );
        } else {
          snackbar.showPersistent(
            `${count} ${count === 1 ? singular.value : plural.value} verwijderd door ${payload.deletedBy}`,
            "info",
          );
        }
        break;
      }
      case "issue-deleted": {
        const payload = parsed.payload as {
          id: number;
          title: string;
          deletedBy: string;
          deletedByUserId: number;
        };
        const isOwnAction =
          Number(authData.value?.id) === payload.deletedByUserId;

        if (isOwnAction) {
          // Short confirmation for editor
          snackbar.showMessage("Verwijderd");
        } else {
          // Full info for others
          snackbar.showPersistent(
            `${capitalSingular.value} "${payload.title}" verwijderd door ${payload.deletedBy}`,
            "info",
          );
        }
        break;
      }
    }
  });

  onUnmounted(unsubscribe);

  return {
    // Exposed for cleanup if needed
  };
}
