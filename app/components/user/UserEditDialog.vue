<template>
  <v-dialog v-model="open" max-width="500px">
    <v-card>
      <v-card-title>{{
        user ? "Gebruiker bewerken" : "Nieuwe gebruiker"
      }}</v-card-title>
      <v-card-text>
        <UserForm
          :key="user?.id"
          :user="user ?? undefined"
          :loading="saving"
          @submit="save"
          @cancel="open = false"
        />
      </v-card-text>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
/** Bewerkt een gebruiker, of maakt een nieuwe aan als `user` null is. */
import type { User, UserResetLink } from "~~/shared/types/User";
import { serverValidationMessage } from "~/utils/serverValidationMessage";

const { user } = defineProps<{ user: User | null }>();
/** created geeft de link waarmee de nieuwe gebruiker een wachtwoord instelt. */
const emit = defineEmits<{ saved: []; created: [link: UserResetLink] }>();
const open = defineModel<boolean>("open", { required: true });

const { create, update } = useUsersApi();
const { showError } = useSnackbar();
const saving = ref(false);

async function save(data: {
  username: string;
  name: string | null;
  role: string;
}) {
  saving.value = true;
  try {
    if (user) {
      await update(user.id, data);
      emit("saved");
    } else {
      const { username, resetLink, reset_link_expires_at, mailSent } =
        await create(data);
      emit("created", {
        username,
        resetLink,
        expiresAt: reset_link_expires_at ?? "",
        mailSent,
      });
    }
    open.value = false;
  } catch (error) {
    console.error("Error saving user:", error);
    const conflict = (error as { statusCode?: number })?.statusCode === 409;
    showError(
      conflict
        ? "Deze gebruikersnaam is al in gebruik"
        : (serverValidationMessage(error) ??
            "De gebruiker kon niet worden opgeslagen"),
    );
  } finally {
    saving.value = false;
  }
}
</script>
