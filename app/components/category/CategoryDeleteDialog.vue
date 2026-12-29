<template>
  <v-dialog v-model="modelValue" max-width="500px">
    <v-card>
      <v-card-title class="text-h5"
        >{{ category?.name }} verwijderen?</v-card-title
      >
      <v-card-text v-if="error">
        <v-alert density="compact" type="error" variant="outlined">
          {{ error }}
        </v-alert>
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

const modelValue = defineModel<boolean>("modelValue");

defineProps<{
  category: Category | null;
  error: string;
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
