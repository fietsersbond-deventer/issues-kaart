<template>
  <div class="legend-container pa-2">
    <div class="legend-list categories-list pa-2">
      <table>
        <tbody>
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
              <CategoryIndicator :category="item" :size="24" />
            </td>
            <td class="text-body-2 text-truncate pa-2">
              {{ item.name }}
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
        </tbody>
      </table>
    </div>
    <div v-if="usedTags.length" class="legend-list tags-list pa-2">
      <table>
        <tbody>
          <tr
            v-for="tag in usedTags"
            :key="`tag-${tag.tag}`"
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
            <td class="tag-cell py-1">
              <!-- description is shown via the info icon, not Tag's own tooltip -->
              <Tag
                :tag="{ ...tag, description: null }"
                :title="tag.label ?? tag.tag"
                class="w-100"
              />
            </td>
            <td class="tag-info-cell">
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
        </tbody>
      </table>
    </div>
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

// All tags that occur on any issue, so tags don't vanish while filtering.
const usedTags = computed(() => {
  const slugs = new Set<string>();
  for (const issue of issues.value) {
    for (const tag of issue.tags ?? []) slugs.add(tag);
  }
  return [...slugs].sort().map(getTag);
});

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
    if (issue.category_id === undefined) return;
    counts[issue.category_id] = (counts[issue.category_id] ?? 0) + 1;
  });

  return counts;
});
</script>

<style>
.legend-container {
  height: auto;
  max-height: 100%;
  display: flex;
  flex-direction: column;
  background: white;
  overflow: hidden;
  /* Contain the overflow */
}

.legend-list {
  padding: 0;
}

.legend-list table {
  width: 100%;
  border-spacing: 0;
  font-size: 0.875rem;
}

/*
 * Categorieën scrollen nooit: deze moeten altijd volledig zichtbaar zijn.
 * scrollbar-gutter reserveert dezelfde breedte als de tags-tabel eronder,
 * zodat de tellerkolommen van beide tabellen uitgelijnd blijven.
 */
.categories-list {
  flex: 0 0 auto;
  overflow-y: hidden;
  scrollbar-gutter: stable;
}

/* Tags nemen alleen de ruimte die ze nodig hebben en scrollen zodra max-height wordt overschreden. */
.tags-list {
  flex: 0 1 auto;
  min-height: 0;
  overflow-y: auto;
  max-height: var(--legend-tags-max-height, 10em);
  scrollbar-gutter: stable;
}

/*
 * Flex in plaats van een tabel: lange tagnamen krimpen, zodat het infoknopje en
 * de teller in beeld blijven.
 */
.tags-list :is(table, tbody) {
  display: block;
}

.tags-list tr {
  display: flex;
  align-items: center;
}

.tag-cell {
  flex: 1 1 auto;
  min-width: 0;
  max-width: 20em;
}

.tag-info-cell {
  flex: 0 0 24px;
}

.tags-list .counter {
  flex: 0 0 3em;
  margin-left: auto;
}

.legend-item {
  min-height: 28px !important;
  height: 28px !important;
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
