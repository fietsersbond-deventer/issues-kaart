<template>
  <div>
    <div class="editor-box">
      <QuillEditor
        v-model:content="content"
        content-type="html"
        :toolbar="toolbar"
        :modules="modules"
        :placeholder="placeholder"
        @blur="sanitizeContent"
        @ready="onReady"
      />
    </div>
    <div v-if="streetView" class="d-flex justify-end mt-1">
      <v-btn
        size="small"
        variant="text"
        prepend-icon="mdi-google-street-view"
        :disabled="streetViewDisabled"
        @click="isStreetViewOpen = true"
      >
        Street View toevoegen
      </v-btn>
    </div>

    <EditorLinkDialog :quill="quill" />
    <EditorStreetViewDialog
      v-if="streetView"
      v-model="isStreetViewOpen"
      @insert="insertStreetView"
    />
  </div>
</template>

<script setup lang="ts">
import { QuillEditor } from "@vueup/vue-quill";
import "@vueup/vue-quill/dist/vue-quill.snow.css";
import EditorLinkDialog from "~/components/editor/EditorLinkDialog.vue";
import EditorStreetViewDialog from "~/components/editor/EditorStreetViewDialog.vue";
import {
  ensureStreetViewEmbedBlotRegistered,
  insertStreetViewIntoQuill,
  type StreetViewEmbedValue,
} from "~/utils/streetViewEmbedBlot";
import sanitizeHtml, { type IOptions } from "sanitize-html";
import { sanitizeHtmlOptions } from "~~/shared/utils/sanitizeHtml";

type EditorProps = InstanceType<typeof QuillEditor>["$props"];
type Quill = ReturnType<InstanceType<typeof QuillEditor>["getQuill"]>;

const {
  toolbar = undefined,
  modules = undefined,
  placeholder = undefined,
  ariaLabel = undefined,
  streetView,
  sanitizeOptions = sanitizeHtmlOptions,
} = defineProps<{
  toolbar?: EditorProps["toolbar"];
  modules?: EditorProps["modules"];
  placeholder?: string;
  ariaLabel?: string;
  /** Toont de knop om een Street View-blok in te voegen. */
  streetView?: boolean;
  streetViewDisabled?: boolean;
  /** Wat er in de tekst mag; gebruik dezelfde regels als de server. */
  sanitizeOptions?: IOptions;
}>();

const content = defineModel<string>();

const quill = shallowRef<Quill>();
const isStreetViewOpen = ref(false);

// Vóór het mounten van de editor, zodat die een opgeslagen omschrijving met
// een Street View-blok meteen goed inleest.
if (streetView) void ensureStreetViewEmbedBlotRegistered();

function onReady(editor: Quill) {
  if (ariaLabel) editor.root.setAttribute("aria-label", ariaLabel);
  quill.value = editor;
}

// vue-quill negeert een lege `content`, dus wissen van buitenaf (bv. na
// plaatsen) moet direct op de Quill-instantie.
watch(content, (value) => {
  if (!value) quill.value?.setText("");
});

// De server schoont bij het opslaan met dezelfde regels op. Hier gebeurt het ook
// bij het verlaten van de editor, zodat je meteen ziet wat er verwijderd wordt.
function sanitizeContent() {
  content.value = sanitizeHtml(content.value ?? "", sanitizeOptions);
}

async function insertStreetView(preview: StreetViewEmbedValue) {
  await insertStreetViewIntoQuill(quill.value, preview, (code) => {
    content.value = `${content.value ?? ""}${code}`;
  });
}
</script>

<style scoped>
.editor-box {
  max-height: 400px;
  overflow-y: auto;
  border: 1px solid rgba(0, 0, 0, 0.12);
  border-radius: 4px;
}

.editor-box :deep(.ql-toolbar.ql-snow) {
  position: sticky;
  top: 0;
  z-index: 1;
  background-color: rgb(var(--v-theme-surface));
}
</style>
