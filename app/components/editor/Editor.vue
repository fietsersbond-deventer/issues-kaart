<template>
  <div>
    <div class="editor-box" @click="onEditorClick">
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
    <p v-if="hasBlurrableImage" class="text-body-2 mt-2">
      <v-icon icon="mdi-blur" size="small" />
      Gezicht of kenteken op de foto? Klik op de foto om het te vervagen.
    </p>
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

    <v-menu v-model="isImageMenuOpen" :target="imageMenuPosition">
      <v-list>
        <v-list-item
          prepend-icon="mdi-blur"
          title="Gezicht of kenteken vervagen"
          @click="imageToBlur = clickedImage"
        />
      </v-list>
    </v-menu>
    <EditorBlurDialog v-model:src="imageToBlur" @blurred="replaceImage" />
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

const { addOriginal } = useBlurredImages();
const isImageMenuOpen = ref(false);
const imageMenuPosition = ref<[x: number, y: number]>([0, 0]);
const clickedImage = ref("");
const imageToBlur = ref<string>();

const hasBlurrableImage = computed(() => {
  const html = new DOMParser().parseFromString(
    content.value ?? "",
    "text/html",
  );
  return [...html.querySelectorAll("img")].some(isBlurrable);
});

function isBlurrable(image: HTMLImageElement) {
  // Google vervaagt gezichten in Street View zelf.
  if (image.closest(".streetview-embed")) return false;
  // Een foto van een andere site kan de browser niet bewerken.
  return /^(data:image|\/api\/images)\//.test(image.getAttribute("src") ?? "");
}

function onEditorClick({ target, clientX, clientY }: MouseEvent) {
  if (!(target instanceof HTMLImageElement) || !isBlurrable(target)) return;
  clickedImage.value = target.getAttribute("src") ?? "";
  imageMenuPosition.value = [clientX, clientY];
  isImageMenuOpen.value = true;
}

/** Ook als de foto vaker in de tekst staat: anders blijft het origineel zichtbaar. */
function replaceImage(blurred: string) {
  content.value = content.value?.replaceAll(clickedImage.value, blurred);
  addOriginal(clickedImage.value);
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

.editor-box :deep(img[src^="data:image/"]),
.editor-box :deep(img[src^="/api/images/"]) {
  cursor: pointer;
}

.editor-box :deep(.streetview-embed img) {
  cursor: inherit;
}

.editor-box :deep(.ql-toolbar.ql-snow) {
  position: sticky;
  top: 0;
  z-index: 1;
  background-color: rgb(var(--v-theme-surface));
}
</style>
