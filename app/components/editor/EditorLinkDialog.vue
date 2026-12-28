<template>
  <v-dialog v-model="isOpen" max-width="600" @after-leave="restoreSelection">
    <v-card>
      <v-card-title>Link toevoegen</v-card-title>
      <v-card-text>
        <v-text-field
          v-model.trim="query"
          :label="`Zoek een ${singular} op titel of plak een link`"
          autofocus
          hide-details
          spellcheck="false"
          @keydown.enter.prevent="insertTyped"
        />
        <v-alert v-if="loadError" type="error" variant="tonal" class="mt-4">
          {{ loadError }}
        </v-alert>
        <v-list v-if="matches.length" density="compact">
          <v-list-item
            v-for="match in matches"
            :key="match.id"
            :title="match.title"
            @click="insertLink(`/kaart/${match.id}`, match.title)"
          />
        </v-list>
        <p
          v-else-if="query && !typedHref && issues"
          role="status"
          class="text-body-2 mt-4"
        >
          Geen {{ plural }} gevonden
        </p>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="isOpen = false">Annuleren</v-btn>
        <v-btn
          color="primary"
          variant="flat"
          :disabled="!typedHref"
          @click="insertTyped"
        >
          Link toevoegen
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
import type { QuillEditor } from "@vueup/vue-quill";
import type { Issue } from "~~/shared/types/Issue";
import { toLinkHref } from "~/utils/toLinkHref";

type Quill = ReturnType<InstanceType<typeof QuillEditor>["getQuill"]>;
type ToolbarModule = {
  addHandler(format: string, handler: (value: boolean) => void): void;
};
type LinkableIssue = Pick<Issue, "id" | "title">;

const MAX_MATCHES = 10;

const { quill } = defineProps<{
  /** De editor waarvan deze dialoog de linkknop (en Ctrl+K) overneemt. */
  quill?: Quill;
}>();

const { singular, plural, capitalPlural } = useIssueTerms();
const isOpen = ref(false);
const query = ref("");
const issues = ref<LinkableIssue[] | null>(null);
const loadError = ref("");
let selection = { index: 0, length: 0 };

const typedHref = computed(() => toLinkHref(query.value));

const matches = computed(() => {
  const terms = query.value.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  return (issues.value ?? [])
    .filter(({ title }) =>
      terms.every((term) => title.toLowerCase().includes(term)),
    )
    .slice(0, MAX_MATCHES);
});

watch(
  () => quill,
  (editor) => {
    if (!editor) return;
    const toolbar = editor.getModule("toolbar") as ToolbarModule;
    toolbar.addHandler("link", (value) => {
      if (value) void open(editor);
      else editor.format("link", false, "user");
    });
  },
  { immediate: true },
);

async function open(editor: Quill) {
  selection = editor.getSelection(true);
  query.value = editor.getText(selection.index, selection.length).trim();
  loadError.value = "";
  isOpen.value = true;
  try {
    issues.value = await $fetch<LinkableIssue[]>("/api/issues", {
      query: { fields: "id,title" },
    });
  } catch {
    loadError.value = `${capitalPlural.value} konden niet worden geladen. Een link plakken kan wel.`;
  }
}

function insertTyped() {
  if (typedHref.value) insertLink(typedHref.value, query.value);
}

/** Maakt van de selectie een link, of voegt zonder selectie het label in. */
function insertLink(href: string, label: string) {
  if (!quill || !isOpen.value) return;
  const { index, length } = selection;
  if (length) quill.formatText(index, length, "link", href, "user");
  else quill.insertText(index, label, "link", href, "user");
  selection = { index: index + (length || label.length), length: 0 };
  isOpen.value = false;
}

// Pas na het sluiten: een open dialoog houdt de focus vast.
function restoreSelection() {
  quill?.setSelection(selection.index, selection.length);
}
</script>
