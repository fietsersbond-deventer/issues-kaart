<template>
  <v-dialog v-model="open" max-width="400px">
    <v-card>
      <v-card-title>Gebruiker verwijderen</v-card-title>
      <v-card-text>
        Weet je zeker dat je de gebruiker "{{ user?.username }}" wilt
        verwijderen?
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn :loading="deleting" color="error" @click="deleteUser">
          Verwijderen
        </v-btn>
        <v-btn @click="open = false">Annuleren</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
/** Vraagt om bevestiging en verwijdert een gebruiker. */
import type { User } from "~~/shared/types/User";
import { serverValidationMessage } from "~/utils/serverValidationMessage";

const { user } = defineProps<{ user: User | null }>();
const emit = defineEmits<{ deleted: [] }>();
const open = defineModel<boolean>("open", { required: true });

const { remove } = useUsersApi();
const { showError } = useSnackbar();
const deleting = ref(false);

async function deleteUser() {
  if (!user) return;

  deleting.value = true;
  try {
    await remove(user.id);
    open.value = false;
    emit("deleted");
  } catch (error) {
    console.error("Error deleting user:", error);
    showError(
      serverValidationMessage(error) ??
        "De gebruiker kon niet worden verwijderd",
    );
  } finally {
    deleting.value = false;
  }
}
</script>
