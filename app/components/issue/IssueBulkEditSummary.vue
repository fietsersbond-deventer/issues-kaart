<template>
  <div>
    <p v-if="summary.changedIds.length === 0">
      Er verandert niets: alle gekozen {{ plural }} zijn al zo ingesteld.
    </p>

    <v-table v-if="summary.categories.length > 0" density="compact">
      <thead>
        <tr>
          <th>Aantal</th>
          <th>Categorie was</th>
          <th>Wordt</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="{ from, count } in summary.categories" :key="from">
          <td>{{ count }}</td>
          <td>{{ categoryName(from) }}</td>
          <td>
            <span v-if="from === categoryId" class="text-medium-emphasis">
              ongewijzigd
            </span>
            <strong v-else-if="categoryId !== null">
              {{ categoryName(categoryId) }}
            </strong>
          </td>
        </tr>
      </tbody>
    </v-table>

    <v-table
      v-if="summary.addedTags.length > 0 || summary.removedTags.length > 0"
      density="compact"
      class="mt-4"
    >
      <thead>
        <tr>
          <th>Aantal</th>
          <th>Tag</th>
          <th>Wijziging</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="{ tag, count, already } in summary.addedTags" :key="tag">
          <td>{{ count }}</td>
          <td><Tag :tag="getTag(tag)" :filterable="false" /></td>
          <td>
            toevoegen
            <span v-if="already > 0" class="text-medium-emphasis">
              ({{ already }} {{ already === 1 ? "heeft" : "hebben" }} hem al)
            </span>
          </td>
        </tr>
        <tr v-for="{ tag, count } in summary.removedTags" :key="tag">
          <td>{{ count }}</td>
          <td><Tag :tag="getTag(tag)" :filterable="false" /></td>
          <td>verwijderen</td>
        </tr>
      </tbody>
    </v-table>

    <v-alert
      v-if="summary.tooManyTags > 0"
      type="error"
      variant="tonal"
      class="mt-4"
    >
      {{ summary.tooManyTags }}
      {{
        summary.tooManyTags === 1 ? `${singular} krijgt` : `${plural} krijgen`
      }}
      zo meer dan {{ MAX_TAGS_PER_ISSUE }} tags. Kies minder tags of verwijder
      er ook een paar.
    </v-alert>
  </div>
</template>

<script setup lang="ts">
/** Laat zien wat een bulkwijziging verandert: was, wordt en het aantal. */
import type { BulkChangeSummary } from "~/utils/summarizeBulkChanges";
import { MAX_TAGS_PER_ISSUE } from "~~/shared/utils/maxTagsPerIssue";

defineProps<{
  summary: BulkChangeSummary;
  /** De nieuwe categorie, of null als die niet verandert. */
  categoryId: number | null;
}>();

const { singular, plural } = useIssueTerms();
const { getCategory } = useCategories();
const { getTag } = useTagsApi();

function categoryName(id: number) {
  return getCategory(id)?.name ?? "Onbekend";
}
</script>

<style scoped>
/* Op een telefoon moeten alle kolommen in beeld blijven: smaller dan de 16px
   van Vuetify, en lange namen breken af. */
th,
td {
  padding-inline: 6px !important;
}

td {
  overflow-wrap: anywhere;
  hyphens: auto;
}

td :deep(.v-chip) {
  height: auto;
  min-height: 26px;
  white-space: normal;
}
</style>
