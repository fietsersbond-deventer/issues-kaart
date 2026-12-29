<template>
  <div>
    <IssueSelectionBar
      v-if="isSelectingIssues"
      :selected-count="selectedIds.length"
      :total-items="totalItems"
      :selecting-all="selectingAll"
      @select-all="selectAllResults"
      @clear="clearSelected"
      @cancel="stopSelecting"
      @print="printSelection"
      @delete="bulkDeleteDialog = true"
    />
    <IssueSearchTable
      v-model:page="page"
      v-model:items-per-page="itemsPerPage"
      v-model:search="search"
      v-model:selected="selectedIds"
      :items="issues"
      :total-items="totalItems"
      :pending="pending"
      :emphasize-filter="emphasizeFilter"
      :selectable="isSelectingIssues"
      @row-click="onRowClick"
      @edit="dialogs?.openEditDialog($event)"
      @delete="dialogs?.confirmDelete($event)"
      @info="dialogs?.showIssueInfo($event)"
      @comments="dialogs?.showComments($event)"
    >
      <template #actions>
        <IssueFilter />
        <v-btn
          v-if="loggedIn && !isSelectingIssues"
          icon="mdi-checkbox-multiple-marked-outline"
          variant="text"
          aria-label="Selecteren"
          @click="startSelecting"
        >
          <v-icon icon="mdi-checkbox-multiple-marked-outline" />
          <v-tooltip
            activator="parent"
            location="top"
            :text="`${capitalPlural} selecteren om af te drukken of te verwijderen`"
          />
        </v-btn>
      </template>
    </IssueSearchTable>

    <IssueDeleteDialog
      v-model="bulkDeleteDialog"
      :count="deletableIds.length"
      :skipped="selectedIds.length - deletableIds.length"
      :loading="deletingSelection"
      :disabled="deletableIds.length === 0"
      @confirm="deleteSelection"
    />

    <IssueListDialogs ref="dialogs" @changed="refreshResults()" />
  </div>
</template>

<script setup lang="ts">
import type { IssueSearchItem } from "~~/shared/types/IssueSearch";

const { capitalPlural, plural } = useIssueTerms();
const { organization } = useRuntimeConfig().public;
useTitle(capitalPlural);
useSeoMeta({
  description: () =>
    `Alle ${plural.value} van ${organization.name} in een lijst, met zoeken en filteren.`,
});

const { trackSiteSearch } = useMatomoTracking();
const issueLocks = useIssueLocks();
const { loggedIn } = useUserSession();

const filterQuery = useFilterQuery();
const { page, itemsPerPage, search, urlSearch } = useListUrlState();

type SearchResponse = {
  items: IssueSearchItem[];
  total: number;
};

const searchQuery = computed(() => ({
  search: urlSearch.value,
  ...filterQuery.value,
}));
// dedupe:'cancel' aborts any request still in flight.
const query = computed(() => ({
  page: page.value,
  itemsPerPage: itemsPerPage.value,
  ...searchQuery.value,
}));
const filters = computed(() =>
  parseSearchTerms(urlSearch.value).map((term) =>
    term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
  ),
);
const { emphasizeFilter } = useFilter(filters);
const {
  data: searchResponse,
  pending,
  refresh: refreshResults,
} = await useFetch<SearchResponse>("/api/issues/search", {
  query,
  // Ingelogd zie je meer resultaten; opnieuw zoeken na in- of uitloggen.
  watch: [loggedIn],
  dedupe: "cancel",
});

watch(urlSearch, () => {
  nextTick(() => {
    if (urlSearch.value) {
      trackSiteSearch(urlSearch.value, totalItems.value);
    }
  });
});

// Search results (including comment counts) come from a separate endpoint,
// so refresh them on persisted changes and after a reconnect.
const realtime = useRealtime();
const refreshingMessages = [
  "issue-created",
  "issue-modified",
  "issue-deleted",
  "issues-deleted",
  "comment-created",
  "comment-modified",
  "comment-deleted",
];
onUnmounted(
  realtime.subscribe((message) => {
    if (refreshingMessages.includes(message.type)) refreshResults();
  }),
);
onUnmounted(realtime.onReconnect(() => refreshResults()));

const dialogs = useTemplateRef("dialogs");

const { getCategory } = useCategories();
const issues = computed(() =>
  (searchResponse.value?.items ?? []).map((issue) => ({
    ...issue,
    ...issueLocks.getEditAvailability(issue.id),
    category: getCategory(issue.category_id),
  })),
);
const totalItems = computed(() => searchResponse.value?.total ?? 0);

const {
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
} = useListBulkActions(searchQuery, refreshResults);

function onRowClick(event: Event, item: IssueSearchItem) {
  if (isSelectingIssues.value) toggleSelected(item.id);
  else gotoIssue(event, item);
}

function gotoIssue(_event: Event, item: IssueSearchItem) {
  navigateTo({
    path: `/kaart/${item.slug || item.id}`,
    query: filterQuery.value,
  });
}
</script>
