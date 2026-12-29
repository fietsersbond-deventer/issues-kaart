<template>
  <div class="slug-input">
    <div class="slug-input-control">
      <span class="slug-input-prefix">{{ prefix }}</span>
      <input
        v-model.trim="slug"
        :aria-label="label"
        autocomplete="off"
        spellcheck="false"
        @input="onInput"
        @change="onChange"
        @blur="retryFailedCheck"
      />
      <v-btn
        class="slug-input-regenerate"
        size="x-small"
        variant="text"
        icon="mdi-refresh"
        :aria-label="regenerateLabel"
        :title="regenerateLabel"
        :disabled="!source.trim()"
        @click="regenerate"
      />
    </div>
    <div v-if="isChecking" class="slug-input-status" role="status">
      Slug controleren…
    </div>
    <div v-if="error" class="slug-input-error" role="alert">
      {{ error }}
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * Het slugveld van onderwerpen en tags. Zonder bestaande slug volgt het veld
 * `source` (titel of label) tot de gebruiker zelf typt. Een bestaande slug
 * verandert alleen bewust, want links gebruiken hem.
 */
const slug = defineModel<string>({ default: "" });
/** Onwaar zolang de slug leeg of fout is, of nog gecontroleerd wordt. */
const valid = defineModel<boolean>("valid", { default: true });
const { source, normalize, validate } = defineProps<{
  source: string;
  normalize: (value: string) => string;
  /** Geeft een vrije slug terug, of een foutmelding als de slug niet kan. */
  validate: (slug: string) => Promise<{ slug: string; error?: string }>;
  /** Het vaste deel van de URL dat voor de slug staat. */
  prefix: string;
  label: string;
  regenerateLabel: string;
}>();

/** Zo lang mag `source` stilstaan voordat de slug gecontroleerd wordt. */
const VALIDATE_DELAY_MS = 400;

let followsSource = !slug.value;
const isChecking = ref(false);
const error = ref("");
let checkFailed = false;
let timer: ReturnType<typeof setTimeout> | undefined;
// Een antwoord telt alleen als de slug intussen niet opnieuw is veranderd.
let latestCheck = 0;

function cancelCheck() {
  clearTimeout(timer);
  latestCheck++;
  isChecking.value = false;
  checkFailed = false;
  error.value = "";
}

function setSlug(value: string, delay = 0) {
  cancelCheck();
  const newSlug = value.trim() ? normalize(value) : "";
  slug.value = newSlug;
  if (newSlug) {
    isChecking.value = true;
    timer = setTimeout(() => void check(newSlug, latestCheck), delay);
  }
  return newSlug;
}

async function check(newSlug: string, id: number) {
  try {
    const result = await validate(newSlug);
    if (id !== latestCheck) return;
    slug.value = result.slug;
    error.value = result.error ?? "";
  } catch (caughtError) {
    if (id !== latestCheck) return;
    console.error("Failed to validate slug:", caughtError);
    error.value = "Slug kon niet gecontroleerd worden.";
    checkFailed = true;
  }
  isChecking.value = false;
}

function onInput() {
  followsSource = false;
  cancelCheck();
}

function onChange(event: Event) {
  // slug.value kan hier nog de waarde van vóór de laatste invoer hebben.
  if (!setSlug((event.target as HTMLInputElement).value))
    error.value = "Slug is verplicht.";
}

function retryFailedCheck() {
  if (checkFailed) setSlug(slug.value);
}

function regenerate() {
  setSlug(source);
}

watch(
  () => source,
  (value) => {
    if (followsSource) setSlug(value, VALIDATE_DELAY_MS);
  },
  { immediate: true },
);

watch(
  () => Boolean(slug.value) && !isChecking.value && !error.value,
  (value) => {
    valid.value = value;
  },
  { immediate: true },
);

onBeforeUnmount(cancelCheck);
</script>

<style scoped>
.slug-input {
  margin-top: 6px;
}

.slug-input-control {
  display: flex;
  align-items: center;
  min-height: 24px;
  font-size: 0.875rem;
}

.slug-input-prefix {
  flex: 0 0 auto;
  color: rgba(var(--v-theme-on-surface), 0.6);
  white-space: nowrap;
}

.slug-input-control input {
  flex: 1;
  min-width: 0;
  margin-left: 2px;
  padding: 2px 4px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.24);
  border-radius: 3px;
  color: rgb(var(--v-theme-on-surface));
  background: transparent;
  font: inherit;
}

.slug-input-control input:focus {
  border-color: rgb(var(--v-theme-primary));
  outline: 1px solid rgb(var(--v-theme-primary));
}

.slug-input-regenerate {
  flex: 0 0 auto;
  margin-left: 2px;
}

.slug-input-status,
.slug-input-error {
  min-height: 20px;
  padding-top: 4px;
  font-size: 0.75rem;
}

.slug-input-status {
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.slug-input-error {
  color: rgb(var(--v-theme-error));
}
</style>
