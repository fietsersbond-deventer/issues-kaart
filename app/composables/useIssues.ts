import { defineStore } from "pinia";
import {
  isExistingIssue,
  type Issue,
  type NewIssue,
  type MapIssue,
} from "~~/shared/types/Issue";
import type { WebSocketMessage } from "~~/shared/types/WebSocketMessages";
import { useThrottleFn } from "@vueuse/core";

export const useIssues = defineStore("issues", () => {
  const ws = useSharedIssuesWebSocket();
  const issues = ref<(MapIssue | NewIssue)[]>([]);

  // Get categories for enriching issues
  const categoryStore = useCategories();
  const { categories } = storeToRefs(categoryStore);

  const fetchOptions = {
    query: { fields: "id,slug,title,legend_id,geometry,imageUrl,tags" },
  };
  // Store creation can happen from several components. Keep the initial request
  // explicit so the kaart page can await it during SSR before Pinia is serialized.
  const {
    data,
    refresh: refreshIssues,
    status,
  } = useFetch<MapIssue[]>("/api/issues", {
    ...fetchOptions,
    immediate: false,
  });

  let hasConnected = ws.status.value === "OPEN";
  watch(ws.status, (state) => {
    if (state !== "OPEN") return;
    if (hasConnected) refreshIssues();
    hasConnected = true;
  });

  function processIssue<T extends MapIssue | NewIssue>(issue: T): T {
    if (issue.geometry && typeof issue.geometry === "string") {
      issue.geometry = JSON.parse(issue.geometry);
    }

    // Enrich with legend data if legend_id exists
    if ("legend_id" in issue && issue.legend_id && categories.value) {
      const legend = categories.value.find((l) => l.id === issue.legend_id);
      if (legend) {
        // Add the full legend object to the issue
        const enrichedIssue = issue;
        enrichedIssue.legend = legend;
        return enrichedIssue;
      }
    }

    return issue;
  }

  // Subscribe to WebSocket messages
  const unsubscribe = ws.subscribe((parsed: WebSocketMessage) => {
    switch (parsed.type) {
      case "issue-created": {
        const issue = processIssue(parsed.payload as Issue);
        const existingIndex = issues.value.findIndex(
          (entry) => entry.id === issue.id,
        );
        if (existingIndex === -1) issues.value.push(issue);
        else issues.value[existingIndex] = issue;
        break;
      }
      case "issue-modified": {
        const issue = processIssue(parsed.payload as Issue);
        const existingIndex = issues.value.findIndex(
          (i) => "id" in i && i.id === ("id" in issue ? issue.id : undefined),
        );

        if (existingIndex !== -1) {
          issues.value[existingIndex] = issue;
        } else {
          issues.value.push(issue);
        }
        break;
      }
      case "issue-deleted": {
        const payload = (parsed as WebSocketMessage<"issue-deleted">).payload;
        const issueId = payload.id;

        issues.value = issues.value.filter((i) => i.id !== issueId);
        break;
      }
      case "issues-deleted": {
        const { ids } = (parsed as WebSocketMessage<"issues-deleted">).payload;
        issues.value = issues.value.filter(
          (i) => i.id === undefined || !ids.includes(i.id),
        );
        break;
      }
      case "issues-imported": {
        // An import adds a tag and may add categories; load those first.
        void Promise.all([categoryStore.refresh(), tagsApi.refreshTags()]).then(
          () => refreshIssues(),
        );
        break;
      }
      default:
        console.debug("Unknown WebSocket message type:", parsed.type);
    }
  });

  // any changes to the selected issue should be reflected in this store
  const { issue } = storeToRefs(useSelectedIssue());
  const { isEditing } = useIsEditing();
  function updateIssue(issue: Issue | NewIssue | null) {
    if (!issue) return;

    const existingIndex = issues.value.findIndex(
      (i) =>
        (isNewIssue(issue) && isNewIssue(i)) ||
        (isExistingIssue(issue) && isExistingIssue(i) && i.id === issue.id),
    );

    if (existingIndex !== -1) {
      // Update existing issue in store
      issues.value[existingIndex] = processIssue(issue);
    } else {
      // Add new issue to store
      issues.value.push(processIssue(issue));
    }
  }
  const throttledUpdate = useThrottleFn(updateIssue, 100);

  // watch issue and update store accordingly
  watch(
    issue,
    (updatedIssue) => {
      throttledUpdate(updatedIssue);
    },
    { deep: true },
  );

  // Cleanup subscription when the store is disposed. Not onUnmounted: in a
  // store that would bind to the first component using it, and leaving that
  // page would stop live updates while the store keeps its data.
  onScopeDispose(unsubscribe);

  watch(
    data,
    (newData) => {
      if (newData) {
        issues.value = newData.map((issue) => processIssue(issue));
      } else {
        issues.value = [];
      }
      // Keep the editor's local preview when replacing the persisted snapshot.
      if (isEditing.value) updateIssue(issue.value);
    },
    // Nuxt serializes Pinia immediately after server prefetch. Copy fetched
    // rows in the same tick so the payload cannot contain an empty issue store.
    { immediate: true, flush: "sync" },
  );

  // Reprocess issues when categories change
  watch(
    categories,
    () => {
      if (issues.value.length > 0) {
        issues.value = issues.value.map((issue) => processIssue(issue));
      }
    },
    { deep: true },
  );

  // Refresh issues when tags change (tags are removed/updated)
  const tagsApi = useTagsApi();
  watch(
    () => tagsApi.tags.value,
    () => {
      refreshIssues();
    },
  );

  async function load() {
    // refresh() resolves after useFetch updates data and the synchronous watcher
    // has copied that result into the serializable Pinia state.
    await refreshIssues();
  }

  function refresh() {
    refreshIssues();
  }

  const isLoaded = computed(() => status.value === "success");

  // Expose CRUD methods (WebSocket handles updates automatically)
  const methods = useIssuesMethods();

  return {
    issues,
    isLoaded,
    load,
    refresh,
    ...methods,
  };
});
