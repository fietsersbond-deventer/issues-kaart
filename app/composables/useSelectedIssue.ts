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
  const { capitalSingular } = useIssueTerms();

  const selectedId = ref<number | null>(null);

  const issue = ref<Issue | NewIssue | null>(null);
  const loadError = ref("");
  // Op de server staat een nieuwere versie dan hier. Begin dan niet met bewerken:
  // opslaan zou de wijziging van een ander overschrijven.
  const isOutdated = ref(false);
  const refreshFailed = ref(false);
  // Alleen het laatste verzoek om het onderwerp te verversen telt.
  let latestRefresh = 0;
  // Onderwerpen die wijzigden terwijl er een onderwerp laadde. Het antwoord kan
  // dan nog de oude versie zijn.
  const modifiedWhileLoading = new Set<number>();

  // Receive live updates for the selected issue
  const ws = useRealtime();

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

  /**
   * Haalt het geselecteerde onderwerp opnieuw op. Het oude blijft staan tot het
   * nieuwe er is, en ook als het ophalen mislukt.
   */
  async function refreshIssue() {
    const refresh = ++latestRefresh;
    refreshFailed.value = false;
    const refreshed = await $fetch<Issue>(
      `/api/issues/${selectedId.value}`,
    ).catch(() => null);
    // Tijdens het bewerken blijft het onderwerp verouderd, zodat getypte tekst
    // niet verdwijnt. Als het bewerken stopt, wordt het opnieuw opgehaald.
    if (refresh !== latestRefresh || isEditing.value) return;
    if (!refreshed) {
      refreshFailed.value = true;
      return;
    }
    issue.value = enrichIssueWithLegend(refreshed);
    isOutdated.value = false;
  }

  /** Laat een lopend verzoek om te verversen vervallen: er komt een ander onderwerp. */
  function resetRefresh() {
    latestRefresh++;
    modifiedWhileLoading.clear();
    isOutdated.value = false;
    refreshFailed.value = false;
  }

  // Subscribe to WebSocket messages
  const unsubscribe = ws.subscribe((parsed) => {
    if (parsed.type === "issue-modified") {
      // Only update the issue we're viewing. While another issue is loading,
      // selectedId can still be the previous one, but issue is empty.
      if (!issue.value) {
        modifiedWhileLoading.add(parsed.payload.id);
      } else if (parsed.payload.id === issue.value.id) {
        isOutdated.value = true;
        if (!isEditing.value) void refreshIssue();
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

  watch(isEditing, (editing) => {
    if (!editing && isOutdated.value) void refreshIssue();
  });

  // Cleanup subscription when the store is disposed. Not onUnmounted: in a
  // store that would bind to the first component using it, and leaving that
  // page would stop live updates while the store keeps its data.
  onScopeDispose(unsubscribe);

  const reload = ref(0);
  onScopeDispose(
    ws.onReconnect(() => {
      if (!isEditing.value) reload.value++;
    }),
  );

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
    resetRefresh();
    if (newId === "new") {
      // The page may already have started the draft; keep what is typed.
      if (selectedId.value !== null || !isNewDraft()) startNewIssue();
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
          if (modifiedWhileLoading.has(loadedIssue.id)) {
            isOutdated.value = true;
            void refreshIssue();
          }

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
            ? `${capitalSingular.value} niet gevonden`
            : `${capitalSingular.value} kon niet worden geladen`;
      }
    }
  };

  // The page for a new issue has its own route without an id.
  const routeId = () => (route.name === "kaart-new" ? "new" : route.params.id);

  watch(
    [routeId, reload],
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

  function isNewDraft() {
    return issue.value !== null && !isExistingIssue(issue.value);
  }

  /** An empty draft; every draft gets its own tags array. */
  function createNewIssue(): NewIssue {
    return { title: "", description: "", tags: [] };
  }

  /**
   * Starts a new issue. The page for a new issue calls this during setup: the
   * global route only changes after that page has rendered, so waiting for the
   * route watcher would mount the form with the previously selected issue.
   */
  function startNewIssue() {
    selectedId.value = null;
    resetRefresh();
    issue.value = createNewIssue();
    isEditing.value = true;
  }

  watch(
    selectedId,
    (id) => {
      if (id === null && !isNewDraft()) {
        issue.value = createNewIssue();
      }
    },
    { immediate: true },
  );

  return {
    selectedId,
    issue,
    loadError,
    isOutdated,
    refreshFailed,
    refreshIssue,
    startNewIssue,
  };
});
