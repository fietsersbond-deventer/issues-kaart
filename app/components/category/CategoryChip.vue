<template>
  <v-chip
    label
    variant="flat"
    size="small"
    :color="category.color"
    :style="{ color: getContrastColor(category.color) }"
    role="button"
    :aria-pressed="active"
    @click.stop.prevent="categoryFilters.toggleCategoryVisibility(category.id)"
    >{{ category.name }}
    <v-tooltip
      v-if="category.description"
      location="top"
      activator="parent"
      max-width="40em"
    >
      <template #default>
        <!-- eslint-disable-next-line vue/no-v-html -->
        <div class="tooltip-content" v-html="category.description"></div>
      </template>
    </v-tooltip>
    <template v-if="active || category.icon" #prepend>
      <v-icon
        v-if="active"
        icon="mdi-check"
        size="16"
        class="mr-1 d-print-none"
      />
      <AppIcon
        v-if="category.icon"
        :icon="category.icon"
        size="16"
        class="mr-2"
      />
    </template>
  </v-chip>
</template>

<script lang="ts" setup>
import type { Category } from "~~/shared/types/Category";

const { category } = defineProps<{ category: Category }>();

// Active when this category is explicitly selected in the ?cat= filter.
const categoryFilters = useCategoryFilters();
const { isShowingAllCategories } = storeToRefs(categoryFilters);
const active = computed(
  () =>
    !isShowingAllCategories.value &&
    categoryFilters.isCategoryVisible(category.id),
);
</script>

<style></style>
