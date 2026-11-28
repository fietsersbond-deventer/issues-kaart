<template>
  <div>
    <h3 class="text-subtitle-1 mb-1">Tags</h3>
    <p class="mb-2">
      Kies per waarde van <strong>{{ tagField }}</strong> bestaande tags of typ
      een nieuwe. Laat leeg voor geen tags. De importtag komt er altijd bij.
    </p>
    <v-table density="compact">
      <thead>
        <tr>
          <th>Waarde</th>
          <th class="text-right">Objecten</th>
          <th class="tags-column">Tags</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.value">
          <td>
            <ImportValueLabel
              :value="row.value"
              :icon="row.sourceIcon"
              :color="row.sourceColor"
            />
          </td>
          <td class="text-right">{{ row.count }}</td>
          <td class="py-2">
            <TagSelect
              v-model="row.tags"
              :label="`Tags voor ${row.value || '(leeg)'}`"
            />
          </td>
        </tr>
      </tbody>
    </v-table>
  </div>
</template>

<script setup lang="ts">
import type { ImportTagRow } from "~/types/ImportTagRow";
import ImportValueLabel from "~/components/admin/import/ImportValueLabel.vue";

const { tagField = "" } = defineProps<{ tagField?: string }>();
const rows = defineModel<ImportTagRow[]>("rows", { required: true });
</script>

<style scoped>
.tags-column {
  min-width: 320px;
}
</style>
