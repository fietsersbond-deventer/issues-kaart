<template>
  <v-dialog v-model="dialog" max-width="420px">
    <v-card>
      <v-card-title>{{
        count === null
          ? `${capitalSingular} verwijderen`
          : `${capitalPlural} verwijderen`
      }}</v-card-title>
      <v-card-text>
        <template v-if="count === null">
          Weet je zeker dat je "{{ title }}" wilt verwijderen?
        </template>
        <template v-else>
          Weet je zeker dat je {{ count }}
          {{ count === 1 ? singular : plural }} wilt verwijderen?
        </template>
        <p v-if="skipped > 0" class="mt-2">
          {{ skipped }}
          {{ skipped === 1 ? `${singular} wordt` : `${plural} worden` }}
          door iemand anders bewerkt en
          {{ skipped === 1 ? "wordt" : "worden" }} overgeslagen.
        </p>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn
          color="error"
          :loading="loading"
          :disabled="disabled"
          @click="emit('confirm')"
        >
          Verwijderen
        </v-btn>
        <v-btn :disabled="loading" @click="dialog = false"> Annuleren </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
// count: the number of issues for a bulk deletion; skipped: selected issues that
// are left out because someone else is editing them.
const {
  title = "",
  count = null,
  skipped = 0,
  disabled = false,
  loading = false,
} = defineProps<{
  title?: string;
  count?: number | null;
  skipped?: number;
  loading?: boolean;
  disabled?: boolean;
}>();
const emit = defineEmits<{ confirm: [] }>();
const dialog = defineModel<boolean>({ required: true });
const { singular, plural, capitalSingular, capitalPlural } = useIssueTerms();
</script>
