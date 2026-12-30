<template>
  <section v-if="removedImages.length" aria-label="Verwijderde foto's">
    <div class="text-subtitle-1">Verwijderde foto's</div>
    <div class="text-caption mb-2">
      Deze foto's zijn uit de beschrijving gehaald. Een foto die nergens meer
      wordt gebruikt, blijft 90 dagen bewaard.
    </div>
    <ul class="removed-images">
      <li v-for="hash in removedImages" :key="hash">
        <img :src="imageAddress(hash)" alt="Verwijderde foto" />
        <v-btn size="small" variant="text" @click="restore(hash)">
          Terugzetten
        </v-btn>
        <v-btn
          size="small"
          variant="text"
          color="error"
          :disabled="!canEdit"
          @click="deletePermanently(hash)"
        >
          Definitief verwijderen
        </v-btn>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
/** Foto's die uit een onderwerp zijn gehaald: terugzetten of definitief verwijderen. */
const { issueId } = defineProps<{ issueId: number }>();
const description = defineModel<string>("description", { required: true });

const { getRemovedImages, deleteRemovedImage } = useIssuesMethods();
const { canEdit } = useIssueEditAvailability(() => issueId);
const { showError } = useSnackbar();

const savedRemovedImages = ref<string[]>([]);
/** Zonder de foto's die al zijn teruggezet, maar nog niet opgeslagen. */
const removedImages = computed(() =>
  savedRemovedImages.value.filter(
    (hash) => !description.value.includes(imageAddress(hash)),
  ),
);

onMounted(async () => {
  try {
    savedRemovedImages.value = await getRemovedImages(issueId);
  } catch (error) {
    console.error("Failed to load removed images:", error);
    showError("Verwijderde foto's konden niet worden geladen");
  }
});

function imageAddress(hash: string) {
  return `/api/images/${hash}`;
}

function restore(hash: string) {
  description.value += `<p><img src="${imageAddress(hash)}"></p>`;
}

async function deletePermanently(hash: string) {
  if (!confirm("Weet je zeker dat je deze foto definitief wilt verwijderen?")) {
    return;
  }
  try {
    await deleteRemovedImage(issueId, hash);
    savedRemovedImages.value = savedRemovedImages.value.filter(
      (removed) => removed !== hash,
    );
  } catch (error) {
    console.error("Failed to delete removed image:", error);
    showError("Foto kon niet worden verwijderd");
  }
}
</script>

<style scoped>
.removed-images {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  padding: 0;
  list-style: none;
}

.removed-images li {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
}

.removed-images img {
  width: 160px;
  height: 120px;
  object-fit: contain;
  background-color: rgba(0, 0, 0, 0.05);
}
</style>
