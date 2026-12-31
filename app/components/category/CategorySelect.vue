<template>
  <v-select
    v-model="category_id"
    :items="categories"
    item-value="id"
    item-title="name"
    dense
    hide-details
    :rules="[(v) => !!v || 'Categorie is verplicht']"
    required
  >
    <template #selection="{ item: category }">
      <div class="d-flex align-center" style="gap: 8px">
        <CategoryIndicator :category="category" :size="20" />
        <span>{{ category.name }}</span>
      </div>
    </template>

    <template #item="{ props: itemProps, item: category }">
      <v-list-item
        v-bind="itemProps"
        :subtitle="getPlainText(category.description) || undefined"
      >
        <template #prepend>
          <div class="me-2">
            <CategoryIndicator :category="category" :size="20" />
          </div>
        </template>
      </v-list-item>
    </template>
  </v-select>
</template>

<script lang="ts" setup>
import { VSelect } from "vuetify/components/VSelect";
import type { Category } from "~~/shared/types/Category";
import { getPlainText } from "~~/shared/utils/getPlainText";

const category_id = defineModel<number | null | undefined>({ required: true });
const { categories } = defineProps<{ categories: Category[] }>();
</script>
