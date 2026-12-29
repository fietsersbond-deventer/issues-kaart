<template>
  <v-table>
    <thead>
      <tr>
        <th>Indicator</th>
        <th>Naam</th>
        <th>Omschrijving</th>
        <th />
      </tr>
    </thead>
    <tbody>
      <tr v-for="item in categories" :key="item.id">
        <td>
          <CategoryIndicator :key="item.id" :category="item" :size="24" />
        </td>
        <td>{{ item.name }}</td>
        <td>
          <!-- eslint-disable vue/no-v-html -->
          <div
            v-if="item.description"
            class="description-preview"
            v-html="item.description"
          />
          <!-- eslint-enable vue/no-v-html -->
          <span v-else class="text-medium-emphasis">Geen omschrijving</span>
        </td>
        <td>
          <v-btn icon variant="text" size="small" @click="emit('edit', item)">
            <v-icon>mdi-pencil</v-icon>
          </v-btn>
          <v-tooltip :text="getUsageText(item)">
            <template #activator="{ props: tooltipProps }">
              <v-btn
                icon
                variant="text"
                size="small"
                color="error"
                :class="hasUsage(item) ? 'disabled' : ''"
                v-bind="tooltipProps"
                @click="if (!hasUsage(item)) emit('delete', item);"
              >
                <v-icon>mdi-delete</v-icon>
              </v-btn>
            </template>
          </v-tooltip>
        </td>
      </tr>
    </tbody>
  </v-table>
</template>

<script setup lang="ts">
import type { Category } from "~~/shared/types/Category";
import type { CategoryUsage } from "~/composables/useCategories";

const { usage } = defineProps<{
  categories: Category[];
  usage: CategoryUsage;
}>();

const emit = defineEmits<{
  (e: "edit" | "delete", category: Category): void;
}>();

function hasUsage(item: Category) {
  if (!item?.id) return false;
  return (usage?.[item.id]?.usage_count ?? 0) > 0;
}

function getUsageText(item: Category) {
  if (!item?.id) return "";
  const count = usage?.[item.id]?.usage_count;
  if (!count) return "";
  return `Deze categorie wordt gebruikt`;
}
</script>

<style>
.color-preview {
  width: 24px;
  height: 24px;
  border-radius: 4px;
  border: 1px solid rgba(0, 0, 0, 0.12);
}

.disabled {
  opacity: 0.26;
}

.description-preview {
  max-width: 300px;
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 1;
  -webkit-box-orient: vertical;
  word-wrap: break-word;
}

.description-preview h2,
.description-preview h3,
.description-preview h4,
.description-preview b,
.description-preview i,
.description-preview strong,
.description-preview em {
  display: inline;
}
</style>
