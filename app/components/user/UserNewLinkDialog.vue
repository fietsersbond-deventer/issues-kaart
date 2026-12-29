<template>
  <v-dialog v-model="open" max-width="480px">
    <v-card v-if="user">
      <v-card-title>Nieuwe reset-link maken</v-card-title>
      <v-card-text>
        <p class="mb-2">
          Er wordt een nieuwe link gemaakt waarmee
          {{ user.name || user.username }} een nieuw wachtwoord kan instellen.
          De link wordt naar {{ user.username }} gemaild.
        </p>
        <v-alert
          v-if="user.reset_link_expires_at"
          type="warning"
          variant="tonal"
          class="mb-2"
        >
          Er is al een link actief tot
          {{ formatExpiryDate(user.reset_link_expires_at) }}. Die werkt daarna
          niet meer.
        </v-alert>
        <p class="text-medium-emphasis">
          Het huidige wachtwoord blijft werken tot de nieuwe link gebruikt is.
          Stuur de link alleen naar de gebruiker zelf.
        </p>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn color="primary" :loading="creating" @click="createLink">
          Link maken
        </v-btn>
        <v-btn @click="open = false">Annuleren</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
/** Vraagt om bevestiging en maakt een nieuwe link om het wachtwoord in te stellen. */
import type { User, UserResetLink } from "~~/shared/types/User";
import { formatExpiryDate } from "~/utils/formatExpiryDate";

const { user } = defineProps<{ user: User | null }>();
const emit = defineEmits<{ created: [link: UserResetLink] }>();
const open = defineModel<boolean>("open", { required: true });

const { createResetLink } = useUsersApi();
const { showError } = useSnackbar();
const creating = ref(false);

async function createLink() {
  if (!user) return;

  const { id, username } = user;
  creating.value = true;
  try {
    const link = await createResetLink(id);
    open.value = false;
    emit("created", { ...link, username });
  } catch (error) {
    console.error("Error creating reset link:", error);
    showError("Kon geen nieuwe link maken");
  } finally {
    creating.value = false;
  }
}
</script>
