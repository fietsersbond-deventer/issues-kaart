import {
  isExistingIssue,
  type Issue,
  type NewIssue,
  type ExistingIssue,
} from "~~/shared/types/Issue";
import { onServerPrefetch } from "vue";

export const useSelectedIssue = defineStore("selectedIssue", () => {
  const route = useRoute();

  const { isEditing } = useIsEditing();

  const selectedId = ref<number | null>(null);

  const issue = ref<Issue | NewIssue | null>(null);
  const loadError = ref("");

  // Use shared WebSocket to receive updates for the selected issue
  const ws = useSharedIssuesWebSocket();

  // Access categories store to enrich issues with legend info
  const { categories } = storeToRefs(useCategories());

  /**
   * Enriches an issue with legend from the categories store
   */
  function enrichIssueWithLegend(issueData: ExistingIssue): ExistingIssue {
    if (issueData.legend_id && categories.value) {
      const legend = categories.value.find((l) => l.id === issueData.legend_id);
      if (legend) {
        return {
          ...issueData,
          legend: legend,
        };
      }
    }
    return issueData;
  }

  watch(
    categories,
    () => {
      if (issue.value && isExistingIssue(issue.value)) {
        issue.value = enrichIssueWithLegend(issue.value);
      }
    },
    { deep: true },
  );

  // Subscribe to WebSocket messages
  const unsubscribe = ws.subscribe((parsed) => {
    if (!selectedId.value) return;

    if (parsed.type === "issue-modified") {
      let updatedIssue = parsed.payload as ExistingIssue;

      // Parse geometry if it's a string
      if (updatedIssue.geometry && typeof updatedIssue.geometry === "string") {
        updatedIssue.geometry = JSON.parse(updatedIssue.geometry);
      }

      // Enrich with legend info from categories store
      updatedIssue = enrichIssueWithLegend(updatedIssue);

      // Only update if this is the issue we're viewing
      if (updatedIssue.id === selectedId.value) {
        issue.value = updatedIssue;
      }
    } else if (parsed.type === "issue-deleted") {
      const deletedId = (
        parsed.payload as WebSocketMessage<"issue-deleted">["payload"]
      ).id;
      // If the issue we're viewing was deleted, navigate away
      if (deletedId === selectedId.value) {
        navigateTo({ path: "/kaart", query: route.query });
      }
    } else if (parsed.type === "issues-deleted") {
      const { ids } =
        parsed.payload as WebSocketMessage<"issues-deleted">["payload"];
      if (selectedId.value !== null && ids.includes(selectedId.value)) {
        navigateTo({ path: "/kaart", query: route.query });
      }
    }
  });

  // Cleanup subscription when the store is disposed. Not onUnmounted: in a
  // store that would bind to the first component using it, and leaving that
  // page would stop live updates while the store keeps its data.
  onScopeDispose(unsubscribe);

  const reload = ref(0);
  let hasConnected = ws.status.value === "OPEN";
  watch(ws.status, (state) => {
    if (state !== "OPEN") return;
    if (hasConnected && !isEditing.value) reload.value++;
    hasConnected = true;
  });

  // Bewaar de promise van de huidige selectie, zodat SSR kan wachten op hetzelfde
  // verzoek dat de store vult. Zo is geen tweede verzoek voor socialmediagegevens
  // nodig en blijft de bestaande laadwijze in de browser behouden.
  let pendingLoad: Promise<void> | undefined;
  const loadSelectedIssue = async (
    newId: unknown,
    onCleanup: (cleanup: () => void) => void,
  ) => {
    // Een routewijziging maakt het vorige verzoek ongeldig. Het antwoord mag de
    // gegevens of foutmelding van een later geselecteerd onderwerp niet vervangen.
    let current = true;
    onCleanup(() => {
      current = false;
    });
    loadError.value = "";
    if (newId === "new") {
      selectedId.value = null;
      isEditing.value = true;
      return;
    }
    const identifier = typeof newId === "string" ? newId : "";
    const numericId = /^\d+$/.test(identifier) ? Number(identifier) : null;
    selectedId.value =
      numericId !== null && Number.isSafeInteger(numericId) && numericId > 0
        ? numericId
        : // Bij een slug is het ID pas na ophalen bekend. Behoud de selectie,
          // zodat de kaart niet tussendoor naar het overzicht uitzoomt.
          numericId === null && identifier
          ? selectedId.value
          : null;
    isEditing.value = false;

    // Fetch full issue data when selecting an issue
    if (identifier) {
      issue.value = null;
      try {
        const loadedIssue = await $fetch<Issue>(
          `/api/issues/${encodeURIComponent(identifier)}`,
        );
        if (current) {
          selectedId.value = loadedIssue.id;
          issue.value = enrichIssueWithLegend(loadedIssue);

          // Redirect numeric IDs to slugs
          if (
            numericId !== null &&
            loadedIssue.slug &&
            loadedIssue.slug !== identifier
          ) {
            navigateTo(
              {
                path: `/kaart/${loadedIssue.slug}`,
                query: route.query,
              },
              { replace: true },
            );
          }
        }
      } catch (error) {
        if (!current) return;
        const status = (error as { statusCode?: number }).statusCode;
        loadError.value =
          status === 404
            ? "Onderwerp niet gevonden"
            : "Onderwerp kon niet worden geladen";
      }
    }
  };

  watch(
    [() => route.params.id, reload],
    ([newId], _oldValue, onCleanup) => {
      pendingLoad = loadSelectedIssue(newId, onCleanup);
      return pendingLoad;
    },
    // Vue stopt niet-synchrone immediate-watchers tijdens SSR na de eerste uitvoering.
    // Daardoor zou onCleanup hierboven worden aangeroepen terwijl $fetch nog loopt.
    // Het antwoord wordt dan ongeldig, ook al is de route niet gewijzigd.
    // Een synchrone watcher blijft actief tijdens SSR en stelt pendingLoad meteen
    // in, voordat de server-prefetch-hook deze promise uitleest.
    { immediate: true, flush: "sync" },
  );

  // Vue wacht op deze hook voordat de component die deze store aanmaakt wordt
  // gerenderd. Het geselecteerde onderwerp is daardoor beschikbaar wanneer de
  // pagina en metadata worden opgebouwd, ook voor crawlers zonder JavaScript.
  // Deze hook draait alleen tijdens SSR; browsernavigatie blijft de watcher gebruiken.
  onServerPrefetch(() => pendingLoad);

  const newIssue: NewIssue = {
    title: "",
    description: "",
    tags: [],
  };

  watch(
    selectedId,
    (id) => {
      if (id === null) {
        issue.value = { ...newIssue };
      }
    },
    { immediate: true },
  );

  return {
    selectedId,
    issue,
    loadError,
  };
});
