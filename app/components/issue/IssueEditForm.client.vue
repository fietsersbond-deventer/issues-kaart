<template>
  <v-form
    v-if="issue"
    v-model="valid"
    class="edit-form"
    lazy-validation
    @submit.prevent="onSubmit"
  >
    <v-card flat class="edit-form-card">
      <v-card-actions>
        <v-spacer />
        <v-btn
          type="submit"
          color="primary"
          :disabled="!canSubmit"
          variant="flat"
          >Opslaan</v-btn
        >
        <v-btn color="secondary" variant="flat" @click="onCancel"
          >Annuleren</v-btn
        >
        <v-btn
          v-if="'id' in issue"
          color="error"
          variant="flat"
          @click="onDelete"
        >
          Verwijderen
        </v-btn>
      </v-card-actions>
      <v-alert v-if="hasConflict" type="warning" class="mx-4">
        Dit onderwerp is intussen gewijzigd. Kopieer je tekst en ververs de
        pagina.
      </v-alert>
      <v-card-text style="height: 100%">
        <v-container fluid class="pa-0">
          <v-row>
            <v-col cols="12">
              <v-text-field
                v-model.trim="issue.title"
                label="Titel"
                :rules="[(v: string) => !!v || 'Titel is verplicht']"
                required
                hide-details="auto"
              />
              <SlugInput
                v-model="issue.slug"
                v-model:valid="isSlugValid"
                :source="issue.title"
                :normalize="slugify"
                :validate="validateSlug"
                :prefix="`${requestURL.origin}/kaart/`"
                label="URL-deel"
                regenerate-label="URL opnieuw genereren op basis van de titel"
              />
            </v-col>

            <v-col cols="12">
              <div class="mb-4">
                <Editor
                  v-model="issue.description"
                  :toolbar="defaultQuillToolbar"
                  :modules="defaultQuillModules"
                  street-view
                  class="description-editor"
                />
                <div
                  v-if="!issue.description"
                  class="text-error text-caption mt-1"
                >
                  Beschrijving is verplicht
                </div>
              </div>
            </v-col>

            <v-col cols="12">
              <CategorySelect
                v-if="categories"
                v-model="issue.category_id"
                :categories="categories"
                label="Categorie"
              />
            </v-col>

            <v-col cols="12">
              <TagSelect v-model="issue.tags" label="Tags" />
            </v-col>

            <!-- Hidden geometry validation field -->
            <v-col cols="12" style="display: none">
              <v-text-field
                v-model="geometryValidation"
                :rules="geometryRules"
                required
              />
            </v-col>

            <!-- Geometry validation message -->
            <v-col v-if="!issue.geometry" cols="12">
              <v-alert type="warning" variant="tonal" class="mb-0">
                Voeg een locatie toe op de kaart door te tekenen met de knoppen
                bovenin de kaart.
              </v-alert>
            </v-col>
          </v-row>
        </v-container>
        <!-- <pre>{{ issue.geometry }}</pre> -->
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn
          type="submit"
          color="primary"
          :disabled="!canSubmit"
          variant="flat"
          >Opslaan</v-btn
        >
        <v-btn color="secondary" variant="flat" @click="onCancel"
          >Annuleren</v-btn
        >
        <v-btn
          v-if="isExistingIssue(issue)"
          color="error"
          variant="flat"
          @click="onDelete"
        >
          Verwijderen
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-form>

  <IssueDeleteDialog
    v-model="showDeleteDialog"
    :title="isExistingIssue(issue) ? issue.title : ''"
    :loading="deleting"
    @confirm="confirmDelete"
  />
</template>

<script setup lang="ts">
import Editor from "~/components/editor/Editor.vue";
import IssueDeleteDialog from "~/components/issue/IssueDeleteDialog.vue";
import {
  isExistingIssue,
  type Issue,
  type NewIssue,
} from "~~/shared/types/Issue";
import { slugify } from "~~/shared/utils/slug";
import { defaultQuillToolbar, defaultQuillModules } from "~/utils/quillConfig";

const valid = ref(true);
const { navigateOnSlugChange } = defineProps<{
  navigateOnSlugChange?: boolean;
}>();
const emit = defineEmits<{ cancel: [] }>();
const showDialog = defineModel<boolean>("dialog", { required: false });
const issue = defineModel<Issue | NewIssue>({ required: true });
const route = useRoute();
const { currentRoute } = useRouter();
const requestURL = useRequestURL();
const isSlugValid = ref(true);
const showDeleteDialog = ref(false);
const deleting = ref(false);
const isSaving = ref(false);
const hasConflict = ref(false);
useIssueEditLock(
  computed(() => (issue.value && "id" in issue.value ? issue.value.id : null)),
);
const { refreshLock } = useIssueLocks();
watch(
  issue,
  () => {
    if (isExistingIssue(issue.value)) refreshLock(issue.value.id);
  },
  { deep: true },
);
const { canEdit: canEditByLock } = useIssueEditAvailability(
  computed(() => (issue.value && "id" in issue.value ? issue.value.id : null)),
);

const oldValue = { ...issue.value };
const isModified = computed(() => {
  return JSON.stringify(issue.value) !== JSON.stringify(oldValue);
});

// Geometry validation using Vuetify rules system
const geometryValidation = computed({
  get: () => (issue.value?.geometry ? "valid" : ""),
  set: () => {}, // No-op setter since this is read-only
});

const geometryRules = [
  (_v: string) =>
    !!issue.value?.geometry ||
    "Voeg een locatie toe op de kaart door te tekenen met de knoppen bovenin de kaart.",
];

// Only enable submit if form is valid (includes geometry validation) AND has modifications AND connection is active AND lock is still held
const canSubmit = computed(() => {
  return (
    valid.value &&
    isModified.value &&
    isConnected.value &&
    isSlugValid.value &&
    canEditByLock.value &&
    !isSaving.value
  );
});

const { update, create, remove, getUniqueSlug } = useIssuesMethods();

function validateSlug(slug: string) {
  return getUniqueSlug(
    slug,
    isExistingIssue(issue.value) ? issue.value.id : undefined,
  );
}
const { categories } = storeToRefs(useCategories());
const { isEditing } = useIsEditing();
const { isConnected } = useConnectionStatus();
const { trackEvent } = useMatomoTracking();
const { user } = useUserSession();
const { refreshTags } = useTagsApi();
const { showError } = useSnackbar();

async function onSubmit() {
  if (isSaving.value) return;

  isSaving.value = true;
  try {
    await saveIssue();
  } finally {
    isSaving.value = false;
  }
}

async function saveIssue() {
  // Prevent submission if connection is lost or lock is lost
  if (!isConnected.value || !isSlugValid.value || !canEditByLock.value) {
    return;
  }

  if (issue.value && valid.value) {
    const username = user.value?.name || "anonymous";
    if (isExistingIssue(issue.value)) {
      const { path } = currentRoute.value;
      const updatedIssue = await update(issue.value.id, issue.value).catch(
        showSaveError,
      );
      if (!updatedIssue) return;
      await refreshTags();
      // Track issue modification in Matomo
      trackEvent(
        "Issue",
        "Modified",
        `Issue #${issue.value.id} by ${username}: ${issue.value.title}`,
      );
      // De gebruiker heeft tijdens het opslaan een ander onderwerp geopend.
      if (currentRoute.value.path !== path) return;
      if (updatedIssue.slug !== issue.value.slug) {
        issue.value.slug = updatedIssue.slug;
      }
      if (
        navigateOnSlugChange !== false &&
        updatedIssue.slug !== route.params.id
      ) {
        showDialog.value = false;
        // Het oude adres bestaat niet meer; de terugknop mag er niet heen gaan.
        return navigateTo(
          { path: `/kaart/${updatedIssue.slug}`, query: route.query },
          { replace: true },
        );
      }
    } else {
      const result = await create(issue.value).catch(showSaveError);
      if (!result) return;
      await refreshTags();
      if (isExistingIssue(result)) {
        // Track issue creation in Matomo
        trackEvent(
          "Issue",
          "Created",
          `Issue #${result.id} by ${username}: ${result.title}`,
        );
        showDialog.value = false;
        return navigateTo(`/kaart/${result.slug}`);
      }
    }
  }
  isEditing.value = false;
  showDialog.value = false;
}

function showSaveError(error: unknown) {
  console.error("Error saving issue:", error);
  // Kan als de bewerkingslock verlopen was en een ander intussen opsloeg.
  hasConflict.value = (error as { statusCode?: number }).statusCode === 409;
  if (!hasConflict.value) showError("Onderwerp kon niet worden opgeslagen");
}

function onCancel() {
  issue.value = { ...oldValue };
  showDialog.value = false;
  isEditing.value = false;
  emit("cancel");
}

async function onDelete() {
  if (isExistingIssue(issue.value)) showDeleteDialog.value = true;
}

async function confirmDelete() {
  if (!isExistingIssue(issue.value)) return;

  deleting.value = true;
  try {
    const issueId = issue.value.id;
    const issueTitle = issue.value.title;
    const name = user.value?.name || "anonymous";
    await remove(issueId);
    trackEvent(
      "Issue",
      "Deleted",
      `Issue #${issueId} by ${name}: ${issueTitle}`,
    );
    showDeleteDialog.value = false;
    showDialog.value = false;
    return navigateTo("/kaart");
  } catch (error) {
    console.error("Error deleting issue:", error);
    showError("Onderwerp kon niet worden verwijderd");
  } finally {
    deleting.value = false;
  }
}
</script>

<style>
.edit-form {
  height: 100%;
  display: flex;
  flex-direction: column;
}

.edit-form-card {
  display: flex;
  flex-direction: column;
  height: 100%;
}

/* De omschrijving krijgt de hoogte die de rest van de pagina overlaat. */
.edit-form .description-editor .editor-box {
  max-height: none;
}

.description-editor .ql-container {
  height: max(250px, calc(100vh - 700px));
}
</style>
