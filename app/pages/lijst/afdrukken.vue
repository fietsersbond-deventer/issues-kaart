<template>
  <div class="print-page">
    <PrintToolbar
      v-model:columns="shownColumns"
      v-model:orientation="orientation"
      :hidden-columns="hiddenColumns"
      :disabled="loading || !issues.length || !shownColumns.length"
      :loading="preparing || renderingMaps"
      @print="print"
    />

    <v-progress-linear v-if="loading" indeterminate class="d-print-none" />
    <v-alert
      v-else-if="error"
      type="error"
      variant="tonal"
      class="d-print-none"
    >
      {{ error }}
    </v-alert>
    <v-alert
      v-else-if="!issues.length"
      type="info"
      variant="tonal"
      class="d-print-none"
    >
      Er zijn geen {{ plural }} geselecteerd. Selecteer ze in de lijst met de
      knop Afdrukken.
    </v-alert>

    <!-- On screen as wide as the printable part of the chosen paper. -->
    <div
      v-if="issues.length"
      ref="sheetRef"
      class="print-sheet"
      :class="`print-sheet--${orientation}`"
    >
      <header class="print-header">
        <h1>{{ heading }}</h1>
        <p>{{ issues.length }} {{ plural }} · {{ printDate }}</p>
      </header>
      <PrintTable
        :issues="issues"
        :columns="shownColumns"
        :map-images="mapImages"
        :rendering-maps="renderingMaps"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import type { PrintColumn } from "~/composables/usePrintColumns";

definePageMeta({ middleware: "auth" });
const { plural, capitalPlural } = useIssueTerms();
useTitle(computed(() => `${capitalPlural.value} afdrukken`));

const { columns, isVisible } = usePrintColumns();
const { orientation } = usePrintOrientation();
const { issues, loading, error } = usePrintIssues();
const { mapImages, renderingMaps } = usePrintMapImages(issues, () =>
  isVisible("map"),
);
const { public: publicConfig } = useRuntimeConfig();

const { getTag } = useTagsApi();

// Choices that would add nothing to this selection.
const hiddenColumns = computed(() => {
  const hidden: PrintColumn[] = [];
  if (!issues.value.some((issue) => issue.lastComment)) hidden.push("comment");
  if (
    !issues.value.some(({ tags }) => tags.some((tag) => getTag(tag).internal))
  )
    hidden.push("internalTags");
  return hidden;
});
// Keeps a hidden choice stored, for a selection in which it does add something.
const shownColumns = computed({
  get: () =>
    columns.value.filter((column) => !hiddenColumns.value.includes(column)),
  set: (value: PrintColumn[]) => {
    columns.value = [
      ...value,
      ...columns.value.filter((column) => hiddenColumns.value.includes(column)),
    ];
  },
});

useHead(() => ({
  style: [
    {
      key: "print-page-size",
      textContent: `@media print { @page { size: A4 ${orientation.value}; margin: 12mm; } }`,
    },
  ],
}));

const heading = computed(() =>
  [publicConfig.organization?.name, capitalPlural.value]
    .filter(Boolean)
    .join(" – "),
);
const printDate = new Intl.DateTimeFormat("nl-NL", {
  dateStyle: "long",
  timeZone: "Europe/Amsterdam",
}).format(new Date());

const sheetRef = useTemplateRef<HTMLElement>("sheetRef");
const preparing = ref(false);

// Waits for the images, so they are in the print.
async function print() {
  preparing.value = true;
  try {
    const images = [...(sheetRef.value?.querySelectorAll("img") ?? [])];
    await Promise.all(
      images.map((image) => image.decode().catch(() => undefined)),
    );
  } finally {
    preparing.value = false;
  }
  window.print();
}
</script>

<style scoped>
.print-page {
  padding: 16px;
}

/* A4 minus the 12mm margins */
.print-sheet {
  max-width: 100%;
}

.print-sheet--landscape {
  width: 273mm;
}

.print-sheet--portrait {
  width: 186mm;
}

.print-header h1 {
  font-size: 1.4rem;
  margin: 0;
}

.print-header p {
  margin: 0 0 12px;
  color: #555;
}

@media print {
  .print-page {
    padding: 0;
  }

  .print-sheet {
    width: auto;
  }
}
</style>
