<template>
  <v-dialog v-model="open" max-width="560px">
    <v-card v-if="link">
      <v-card-title>Link om wachtwoord in te stellen</v-card-title>
      <v-card-text>
        <v-alert
          :type="link.mailSent ? 'success' : 'warning'"
          variant="tonal"
          class="mb-4"
        >
          <template v-if="link.mailSent">
            De link is gemaild naar {{ link.username }}.
          </template>
          <template v-else>
            De mail naar {{ link.username }} kon niet worden verstuurd. Stuur de
            link zelf door.
          </template>
        </v-alert>
        <div class="d-flex align-center">
          <span class="text-caption text-truncate" :title="link.resetLink">
            {{ link.resetLink }}
          </span>
          <v-btn
            variant="text"
            color="primary"
            prepend-icon="mdi-content-copy"
            class="ml-2"
            @click="copyLink"
          >
            Kopieer link
          </v-btn>
        </div>
        <p class="text-caption text-medium-emphasis mt-2">
          Geldig tot {{ formatExpiryDate(link.expiresAt) }}. De link wordt
          alleen nu getoond; maak zo nodig een nieuwe.
        </p>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn @click="open = false">Sluiten</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
/**
 * Toont een nieuwe link om het wachtwoord in te stellen. Dat kan maar één keer:
 * de server bewaart alleen een hash.
 */
import type { UserResetLink } from "~~/shared/types/User";
import { formatExpiryDate } from "~/utils/formatExpiryDate";

const { link } = defineProps<{ link: UserResetLink | null }>();
const open = defineModel<boolean>("open", { required: true });

const { showSuccess, showError } = useSnackbar();

async function copyLink() {
  if (!link) return;

  try {
    await navigator.clipboard.writeText(link.resetLink);
    showSuccess("Link is gekopieerd naar het klembord");
  } catch (error) {
    console.error("Failed to copy link:", error);
    showError("Kon de link niet kopiëren");
  }
}
</script>
