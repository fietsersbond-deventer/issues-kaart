<template>
  <v-dialog v-model="open" max-width="600px">
    <v-card>
      <v-card-title>{{ title }}</v-card-title>
      <v-card-text v-if="!summary">
        <p class="mb-4">Wat je leeg laat, blijft ongewijzigd.</p>
        <!-- Zonder regels: hier is de categorie niet verplicht. -->
        <CategorySelect
          v-model="categoryId"
          :categories="categories ?? []"
          :rules="[]"
          label="Categorie"
          clearable
          class="mb-4"
        />
        <TagSelect v-model="addTags" label="Tags toevoegen" />
        <TagSelect
          v-model="removeTags"
          label="Tags verwijderen"
          existing-only
        />
        <p v-if="skippedText">{{ skippedText }}</p>
      </v-card-text>
      <v-card-text v-else>
        <IssueBulkEditSummary :summary="summary" :category-id="categoryId" />
        <p v-if="skippedText" class="mt-4">{{ skippedText }}</p>
        <p v-if="canSave" class="mt-4">
          <strong>Je kunt dit niet ongedaan maken.</strong>
        </p>
      </v-card-text>
      <v-card-actions v-if="!summary">
        <v-spacer />
        <v-btn
          color="primary"
          :loading="loading"
          :disabled="editableIds.length === 0 || !hasChanges"
          @click="showSummary"
        >
          Volgende
        </v-btn>
        <v-btn @click="open = false"> Annuleren </v-btn>
      </v-card-actions>
      <v-card-actions v-else>
        <v-spacer />
        <v-btn
          color="error"
          :loading="saving"
          :disabled="!canSave"
          @click="save"
        >
          {{ countText(summary.changedIds.length) }} wijzigen
        </v-btn>
        <v-btn :disabled="saving" @click="currentIssues = null"> Terug </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
import { serverValidationMessage } from "~/utils/serverValidationMessage";
import {
  summarizeBulkChanges,
  type BulkEditIssue,
} from "~/utils/summarizeBulkChanges";

/**
 * Geeft meerdere onderwerpen tegelijk een categorie, en voegt tags toe of haalt
 * ze weg. Toont eerst wat er verandert en vraagt om bevestiging. Onderwerpen die
 * iemand anders bewerkt, blijven ongewijzigd.
 */
const { issueIds } = defineProps<{ issueIds: number[] }>();
const open = defineModel<boolean>("open", { required: true });

const { singular, plural, capitalPlural } = useIssueTerms();
const { categories } = storeToRefs(useCategories());
const { editableIds, skippedText } = useEditableIssueIds(() => issueIds);
const { getCategoriesAndTags, updateMany } = useIssuesMethods();
const { showError } = useSnackbar();

const categoryId = ref<number | null>(null);
const addTags = ref<string[]>([]);
const removeTags = ref<string[]>([]);
const loading = ref(false);
const saving = ref(false);

/** Alle onderwerpen zoals ze nu zijn; gevuld zolang de samenvatting open is. */
const currentIssues = ref<BulkEditIssue[] | null>(null);

const hasChanges = computed(
  () =>
    categoryId.value !== null ||
    addTags.value.length > 0 ||
    removeTags.value.length > 0,
);

const summary = computed(() => {
  if (!currentIssues.value) return null;
  const ids = new Set(editableIds.value);
  return summarizeBulkChanges(
    currentIssues.value.filter((issue) => ids.has(issue.id)),
    {
      categoryId: categoryId.value,
      addTags: addTags.value,
      removeTags: removeTags.value,
    },
  );
});
const canSave = computed(
  () =>
    summary.value !== null &&
    summary.value.changedIds.length > 0 &&
    summary.value.tooManyTags === 0,
);

const title = computed(() =>
  summary.value
    ? "Controleer de wijziging"
    : `${countText(editableIds.value.length)} wijzigen`,
);

function countText(count: number) {
  return `${count} ${count === 1 ? singular.value : plural.value}`;
}

watch(open, (isOpen) => {
  if (!isOpen) return;
  categoryId.value = null;
  addTags.value = [];
  removeTags.value = [];
  currentIssues.value = null;
});

async function showSummary() {
  loading.value = true;
  try {
    currentIssues.value = await getCategoriesAndTags();
  } catch (error) {
    console.error("Failed to load current categories and tags:", error);
    showError("De huidige categorieën en tags konden niet worden opgehaald");
  } finally {
    loading.value = false;
  }
}

async function save() {
  if (!summary.value) return;
  saving.value = true;
  try {
    await updateMany(summary.value.changedIds, {
      category_id: categoryId.value ?? undefined,
      addTags: addTags.value,
      removeTags: removeTags.value,
    });
    open.value = false;
  } catch (error) {
    console.error("Failed to update selected issues:", error);
    showError(
      serverValidationMessage(error) ??
        `${capitalPlural.value} konden niet worden gewijzigd`,
    );
  } finally {
    saving.value = false;
  }
}
</script>
