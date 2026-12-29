<template>
  <v-dialog v-model="modelValue" max-width="500px">
    <v-card>
      <v-card-title class="text-h5"
        >{{ category?.name }} verwijderen?</v-card-title
      >
      <v-card-text v-if="error">
        <v-alert density="compact" type="error" variant="outlined" class="mb-3">
          {{ error }}
        </v-alert>
        <div
          v-if="
            category && (usage[category.id]?.used_by_issues.length ?? 0) > 0
          "
        >
          <div class="text-subtitle-1 mb-2">
            Deze categorie wordt gebruikt door de volgende meldingen:
          </div>
          <v-list density="compact">
            <v-list-item
              v-for="issue in usage[category.id]?.used_by_issues || []"
              :key="issue.id"
              :to="`/kaart/${issue.slug || issue.id}`"
              class="px-0"
            >
              <v-list-item-title>{{ issue.title }}</v-list-item-title>
            </v-list-item>
          </v-list>
        </div>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn
          v-if="!error"
          color="primary"
          variant="text"
          @click="confirmDelete"
        >
          Ja, verwijder
        </v-btn>
        <v-btn color="error" variant="text" @click="close">
          {{ error ? "Sluiten" : "Annuleren" }}
        </v-btn>
        <v-spacer />
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
import type { Category } from "~~/shared/types/Category";
import type { CategoryUsage } from "~/composables/useCategories";

const modelValue = defineModel<boolean>("modelValue");

defineProps<{
  category: Category | null;
  error: string;
  usage: CategoryUsage;
}>();

const emit = defineEmits<{
  (e: "confirm"): void;
}>();

function confirmDelete() {
  emit("confirm");
}

function close() {
  modelValue.value = false;
}
</script>
