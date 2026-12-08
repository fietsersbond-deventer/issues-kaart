<template>
  <div class="legend-container pa-2">
    <v-table class="legend-list categories-list pa-2">
      <tr
        v-for="item in usedCategories"
        :key="item.id"
        class="legend-item clickable"
        :class="{ 'legend-item--disabled': !isCategoryVisible(item.id) }"
        density="compact"
        tabindex="0"
        role="checkbox"
        :aria-checked="isCategoryVisible(item.id)"
        @click="toggleCategoryVisibility(item.id)"
        @keydown.enter.prevent="toggleCategoryVisibility(item.id)"
        @keydown.space.prevent="toggleCategoryVisibility(item.id)"
      >
        <td>
          <LegendIndicator :legend="item" :size="24" />
        </td>
        <td
          class="text-body-2 text-truncate pa-2"
          @mouseenter="checkTruncated($event, `cat-${item.id}`)"
        >
          {{ item.name }}
          <v-tooltip
            activator="parent"
            location="top"
            :text="item.name"
            :disabled="truncatedKey !== `cat-${item.id}`"
          />
        </td>
        <td>
          <MapLegendDescription
            v-if="item.description"
            :name="item.name"
            :description="item.description"
          />
        </td>
        <td class="ps-2 font-weight-thin text-right counter">
          {{ countIssues[item.id] }}
        </td>
      </tr>
    </v-table>
    <v-table v-if="visibleTags.length" class="legend-list tags-list pa-2">
      <tr
        v-for="tag in visibleTags"
        :key="`tag-${tag.tag}`"
        :data-tag="tag.tag"
        class="legend-item clickable"
        :class="{ 'legend-item--disabled': isTagDisabled(tag.tag) }"
        density="compact"
        tabindex="0"
        role="checkbox"
        :aria-checked="hasTag(tag.tag)"
        :aria-disabled="isTagDisabled(tag.tag)"
        @click="onTagClick(tag.tag)"
        @keydown.enter.prevent="onTagClick(tag.tag)"
        @keydown.space.prevent="onTagClick(tag.tag)"
      >
        <td
          colspan="2"
          class="py-1"
          @mouseenter="checkTruncated($event, `tag-${tag.tag}`)"
        >
          <!-- description is shown via the info icon, not Tag's own tooltip -->
          <Tag :tag="{ ...tag, description: null }" class="legend-tag w-100" />
          <v-tooltip
            activator="parent"
            location="top"
            :text="tag.label ?? tag.tag"
            :disabled="truncatedKey !== `tag-${tag.tag}`"
          />
        </td>
        <td>
          <MapLegendDescription
            v-if="tag.description"
            :name="tag.label ?? tag.tag"
            :description="tag.description"
          />
        </td>
        <td class="ps-2 font-weight-thin text-right counter">
          {{ selectedIssuesTagCount[tag.tag] ?? 0 }}
        </td>
      </tr>
    </v-table>
    <IssueFilter v-if="hiddenTagCount">
      <template #activator="{ open }">
        <button type="button" class="legend-more-tags" @click="open">
          en {{ hiddenTagCount }} andere
          {{ hiddenTagCount === 1 ? "tag" : "tags" }}
        </button>
      </template>
    </IssueFilter>
  </div>
</template>

<script setup lang="ts">
const { toggleCategoryVisibility, isCategoryVisible } = useCategoryFilters();
const { usedCategories } = storeToRefs(useCategoryFilters());
const { issues } = storeToRefs(useIssues());
const { selectedIssues } = useSelectedIssues();
const { hasTag, toggleTag } = useTagFilters();
const { getTag } = useTagsApi();

const selectedIssuesTagCount = computed(() => {
  const counts: Record<string, number> = {};
  for (const issue of selectedIssues.value) {
    for (const tag of issue.tags ?? []) {
      counts[tag] = (counts[tag] ?? 0) + 1;
    }
  }
  return counts;
});

// The legend shows only the most used tags. Departments with many tags see
// most of them disappear behind a link, which nudges them to keep few tags.
const MAX_LEGEND_TAGS = 8;

// How often each tag occurs over all issues, so tags don't vanish or move
// while filtering.
const tagUsage = computed(() => {
  const counts = new Map<string, number>();
  for (const issue of issues.value) {
    for (const tag of issue.tags ?? []) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return counts;
});

// Most used first; equally used tags in alphabetical order.
const usedTags = computed(() =>
  [...tagUsage.value.keys()].sort(
    (a, b) =>
      tagUsage.value.get(b)! - tagUsage.value.get(a)! || a.localeCompare(b),
  ),
);

// An active tag outside the top stays visible so it can be switched off.
const visibleTags = computed(() => {
  const top = usedTags.value.slice(0, MAX_LEGEND_TAGS);
  const activeOutsideTop = usedTags.value
    .slice(MAX_LEGEND_TAGS)
    .filter((tag) => hasTag(tag));
  return [...top, ...activeOutsideTop].map(getTag);
});

// Long names are cut off; only then a tooltip shows the full name.
const truncatedKey = ref<string | null>(null);
function checkTruncated(event: MouseEvent, key: string) {
  const cell = event.currentTarget as HTMLElement;
  const text = cell.querySelector<HTMLElement>(".tag-label") ?? cell;
  truncatedKey.value = text.scrollWidth > text.clientWidth ? key : null;
}

const hiddenTagCount = computed(
  () => usedTags.value.length - visibleTags.value.length,
);

// An active tag stays clickable so it can always be deselected.
function isTagDisabled(tag: string) {
  return !selectedIssuesTagCount.value[tag] && !hasTag(tag);
}

function onTagClick(tag: string) {
  if (!isTagDisabled(tag)) toggleTag(tag);
}

const countIssues = computed(() => {
  const counts: Record<number, number> = {};
  selectedIssues.value.forEach((issue) => {
    if (issue.legend_id === undefined) return;
    counts[issue.legend_id] = (counts[issue.legend_id] ?? 0) + 1;
  });

  return counts;
});
</script>

<style>
/* Categorieën en tags scrollen samen; de container begrenst de hoogte. */
.legend-container {
  height: auto;
  max-height: 100%;
  display: flex;
  flex-direction: column;
  background: white;
  overflow-y: auto;
}

.legend-list {
  padding: 0;
  flex: 0 0 auto;
}

/* Vaste kolombreedtes, zodat lange namen worden afgekapt in plaats van de legenda breder te maken. */
.legend-list table {
  table-layout: fixed;
  width: 100%;
}

.categories-list td:first-child {
  width: 56px;
}

.legend-list td:nth-last-child(2) {
  width: 28px;
}

.legend-tag {
  max-width: 100%;
}

.legend-tag .v-chip__content {
  min-width: 0;
  overflow: hidden;
}

.legend-tag .tag-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.legend-more-tags {
  display: block;
  width: 100%;
  text-align: left;
  padding: 6px 16px 4px;
  font-size: 0.8125rem;
  color: rgba(0, 0, 0, 0.6);
}

.legend-more-tags:hover {
  color: rgba(0, 0, 0, 0.87);
  text-decoration: underline;
}

.legend-item {
  min-height: 28px !important;
  height: 28px !important;
  padding: 0 8px !important;
  transition:
    opacity 0.2s ease,
    background-color 0.2s ease;
}

.counter {
  width: 3em;
}

.legend-item.clickable {
  cursor: pointer;
}

.legend-item.clickable:hover {
  background-color: rgba(0, 0, 0, 0.04);
}

.legend-item:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: -2px;
}

.legend-item--disabled {
  opacity: 0.4;
}

.legend-item[aria-disabled="true"] {
  pointer-events: none;
}

.legend-item--disabled:hover {
  background-color: rgba(0, 0, 0, 0.08);
}

.color-preview {
  width: 16px;
  height: 16px;
  border-radius: 2px;
  border: 1px solid rgba(0, 0, 0, 0.1);
}

.tooltip-content {
  line-height: 1.5;
}

.tooltip-content h2,
.tooltip-content h3,
.tooltip-content h4 {
  margin: 0.5em 0 0.25em 0;
  font-size: inherit;
}

.tooltip-content p {
  margin: 0.5em 0;
}

.tooltip-content ul,
.tooltip-content ol {
  margin: 0.5em 0;
  padding-left: 1.5em;
}

.tooltip-content li {
  margin: 0.25em 0;
}

.legend-icon-image {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  object-fit: cover;
}
</style>
