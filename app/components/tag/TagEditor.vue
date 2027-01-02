<template>
  <!-- Create/Edit Dialog -->
  <v-dialog
    v-model="isDialogOpen"
    max-width="700px"
    @update:model-value="handleDialogClose"
  >
    <v-card>
      <v-card-title>
        {{ isEditing ? "Tag bewerken" : "Nieuwe tag" }}
      </v-card-title>

      <v-card-text>
        <v-form v-model="valid">
          <v-row>
            <v-col cols="12">
              <v-text-field
                v-model="form.label"
                label="Label"
                hint="Gebruikersvriendelijke naam"
                persistent-hint
                :rules="[requiredRule]"
              />
              <SlugInput
                :key="editorSession"
                v-model="form.tag"
                v-model:valid="slugValid"
                :source="form.label"
                :normalize="normalizeTagSlug"
                :validate="validateSlug"
                prefix="?tag="
                label="Slug"
                regenerate-label="Slug opnieuw genereren op basis van het label"
              />
            </v-col>

            <v-col cols="12">
              <v-switch
                v-model="form.internal"
                label="Alleen zichtbaar na inloggen"
                color="primary"
                hide-details
              />
            </v-col>

            <v-col cols="12">
              <div class="text-subtitle-2 mb-2">Icoon</div>
              <div class="d-flex align-center ga-2">
                <AppIcon
                  :icon="form.icon || 'mdi-tag-outline'"
                  size="24"
                  color="grey"
                />
                <span class="text-caption text-medium-emphasis">
                  {{ form.icon || "Geen icoon" }}
                </span>
              </div>
            </v-col>

            <v-col cols="12">
              <div class="text-subtitle-2 mb-2">Omschrijving</div>
              <Editor
                v-model="form.description"
                :toolbar="descriptionToolbar"
                :sanitize-options="sanitizeDescriptionOptions"
                class="description"
                aria-label="Omschrijving"
              />
            </v-col>

            <v-col cols="12">
              <IconSelector v-model="form.icon" :preview-color="'#808080'" />
            </v-col>
          </v-row>
        </v-form>
      </v-card-text>

      <v-card-actions>
        <v-spacer />
        <v-btn
          color="primary"
          :loading="saving"
          :disabled="!valid || !slugValid"
          @click="handleSave"
        >
          Opslaan
        </v-btn>
        <v-btn variant="text" @click="handleCancel">Annuleren</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
import type { Tag } from "~~/shared/types/Tag";
import { sanitizeDescriptionOptions } from "~~/shared/utils/sanitizeDescriptionOptions";
import { normalizeTagSlug } from "~~/shared/utils/slug";
import { descriptionToolbar } from "~/utils/descriptionToolbar";

type TagForm = {
  tag: string;
  label: string;
  description: string;
  icon?: string;
  internal: boolean;
};

const tagsApi = useTagsApi();
const { create, update } = tagsApi;

// Dialog state
const isDialogOpen = defineModel("open", { type: Boolean, default: false });

// Form state
const form = ref<TagForm>({
  tag: "",
  label: "",
  description: "",
  icon: undefined,
  internal: false,
});
const valid = ref(false);
const saving = ref(false);

// Edit state
const isEditing = ref(false);
const editingTagId = ref<number | null>(null);
const slugValid = ref(true);
// Een nieuwe waarde geeft elk geopend venster een vers slugveld.
const editorSession = ref(0);

async function validateSlug(slug: string) {
  const taken = tagsApi.tags.some(
    (tag) => tag.tag === slug && tag.id !== editingTagId.value,
  );
  return {
    slug,
    error: taken ? "Er bestaat al een tag met deze slug." : undefined,
  };
}

// Public methods for parent component
function openCreateDialog() {
  isEditing.value = false;
  editingTagId.value = null;
  editorSession.value++;
  form.value = {
    tag: "",
    label: "",
    description: "",
    icon: undefined,
    internal: false,
  };
  isDialogOpen.value = true;
}

function openEditDialog(tag: Tag) {
  isEditing.value = true;
  editingTagId.value = tag.id;
  editorSession.value++;
  form.value = {
    tag: tag.tag,
    label: tag.label ?? tag.tag,
    description: tag.description ?? "",
    icon: tag.icon ?? undefined,
    internal: tag.internal,
  };
  isDialogOpen.value = true;
}

// Event handlers
async function handleSave() {
  const tagValue = normalizeTagSlug(form.value.tag || "");
  if (!tagValue) return;

  saving.value = true;

  try {
    const payload = {
      tag: tagValue,
      label: form.value.label.trim() || form.value.tag.trim() || tagValue,
      description: form.value.description.trim() || null,
      icon: form.value.icon?.trim() || null,
      internal: form.value.internal,
    };

    if (isEditing.value && editingTagId.value !== null) {
      await update(editingTagId.value, payload);
    } else {
      await create(payload);
    }

    emit("saved");
    handleCancel();
  } catch (error) {
    console.error("Failed to save tag:", error);
    useSnackbar().showError("Tag kon niet worden opgeslagen");
  } finally {
    saving.value = false;
  }
}

function handleCancel() {
  isDialogOpen.value = false;
  form.value = {
    tag: "",
    label: "",
    description: "",
    icon: undefined,
    internal: false,
  };
  editingTagId.value = null;
  isEditing.value = false;
}

function handleDialogClose() {
  if (!isDialogOpen.value) {
    handleCancel();
  }
}

// Expose methods for parent
defineExpose({
  openCreateDialog,
  openEditDialog,
});

// Emit events
const emit = defineEmits<{
  saved: [];
}>();
</script>

<style scoped>
.description :deep(.ql-container.ql-snow) {
  font-size: 1rem;
}

.description :deep(.ql-editor) {
  min-height: 120px;
}
</style>
