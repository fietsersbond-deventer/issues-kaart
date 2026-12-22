<template>
  <div>
    <v-card class="mb-4">
      <v-card-title class="d-flex align-center">
        <span>Gebruikers</span>
        <v-spacer />
        <v-btn
          color="primary"
          prepend-icon="mdi-plus"
          @click="showNewUserDialog = true"
        >
          Nieuwe gebruiker
        </v-btn>
      </v-card-title>
      <v-card-text>
        <v-table>
          <thead>
            <tr>
              <th>Gebruikersnaam</th>
              <th>Naam</th>
              <th>Rol</th>
              <th>Wachtwoordlink</th>
              <th>Acties</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="user in users" :key="user.id">
              <td>{{ user.username }}</td>
              <td>{{ user.name || "-" }}</td>
              <td>{{ roleLabel(user.role) }}</td>
              <td class="text-caption">
                <template v-if="user.reset_link_expires_at">
                  Actief tot {{ formatExpiryDate(user.reset_link_expires_at) }}
                </template>
                <template v-else>-</template>
              </td>
              <td v-if="canManage(user)">
                <v-btn
                  aria-label="Gebruiker bewerken"
                  icon="mdi-pencil"
                  variant="text"
                  color="primary"
                  size="small"
                  class="mr-2"
                  @click="editUser(user)"
                />
                <!-- Een span, omdat een uitgeschakelde knop geen tooltip toont -->
                <span class="d-inline-block mr-2">
                  <v-btn
                    aria-label="Nieuwe reset-link maken"
                    icon="mdi-link-variant"
                    variant="text"
                    color="primary"
                    size="small"
                    :disabled="isOwnAccount(user)"
                    :loading="creatingLinkFor === user.id"
                    @click="confirmResetLink(user)"
                  />
                  <v-tooltip activator="parent" location="top">
                    {{
                      isOwnAccount(user)
                        ? "Gebruik 'Wachtwoord vergeten' voor je eigen account"
                        : "Nieuwe reset-link maken"
                    }}
                  </v-tooltip>
                </span>
                <v-btn
                  aria-label="Gebruiker verwijderen"
                  icon="mdi-delete"
                  variant="text"
                  color="error"
                  size="small"
                  @click="confirmDelete(user)"
                />
              </td>
              <td v-else />
            </tr>
          </tbody>
        </v-table>
      </v-card-text>
    </v-card>

    <!-- Edit User Dialog -->
    <v-dialog v-model="showEditDialog" max-width="500px">
      <v-card>
        <v-card-title>Gebruiker bewerken</v-card-title>
        <v-card-text>
          <UserForm
            v-if="editedUser"
            :user="editedUser"
            :loading="loading"
            @submit="updateUser"
            @cancel="showEditDialog = false"
          />
        </v-card-text>
      </v-card>
    </v-dialog>

    <!-- New User Dialog -->
    <v-dialog v-model="showNewUserDialog" max-width="500px">
      <v-card>
        <v-card-title>Nieuwe gebruiker</v-card-title>
        <v-card-text>
          <UserForm
            :loading="loading"
            @submit="createUser"
            @cancel="showNewUserDialog = false"
          />
        </v-card-text>
      </v-card>
    </v-dialog>

    <!-- Nieuwe link om het wachtwoord in te stellen: één keer getoond, de server bewaart alleen een hash -->
    <v-dialog v-model="showResetLinkDialog" max-width="560px">
      <v-card v-if="shownResetLink">
        <v-card-title>Link om wachtwoord in te stellen</v-card-title>
        <v-card-text>
          <v-alert
            :type="shownResetLink.mailSent ? 'success' : 'warning'"
            variant="tonal"
            class="mb-4"
          >
            <template v-if="shownResetLink.mailSent">
              De link is gemaild naar {{ shownResetLink.username }}.
            </template>
            <template v-else>
              De mail naar {{ shownResetLink.username }} kon niet worden
              verstuurd. Stuur de link zelf door.
            </template>
          </v-alert>
          <div class="d-flex align-center">
            <span
              class="text-caption text-truncate"
              :title="shownResetLink.resetLink"
            >
              {{ shownResetLink.resetLink }}
            </span>
            <v-btn
              variant="text"
              color="primary"
              prepend-icon="mdi-content-copy"
              class="ml-2"
              @click="copyResetLink"
            >
              Kopieer link
            </v-btn>
          </div>
          <p class="text-caption text-medium-emphasis mt-2">
            Geldig tot {{ formatExpiryDate(shownResetLink.expiresAt) }}. De link
            wordt alleen nu getoond; maak zo nodig een nieuwe.
          </p>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="showResetLinkDialog = false">Sluiten</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Bevestiging voor een nieuwe link om het wachtwoord in te stellen -->
    <v-dialog v-model="showConfirmLinkDialog" max-width="480px">
      <v-card v-if="linkUser">
        <v-card-title>Nieuwe reset-link maken</v-card-title>
        <v-card-text>
          <p class="mb-2">
            Er wordt een nieuwe link gemaakt waarmee
            {{ linkUser.name || linkUser.username }} een nieuw wachtwoord kan
            instellen. De link wordt naar {{ linkUser.username }} gemaild.
          </p>
          <v-alert
            v-if="linkUser.reset_link_expires_at"
            type="warning"
            variant="tonal"
            class="mb-2"
          >
            Er is al een link actief tot
            {{ formatExpiryDate(linkUser.reset_link_expires_at) }}. Die werkt
            daarna niet meer.
          </v-alert>
          <p class="text-medium-emphasis">
            Het huidige wachtwoord blijft werken tot de nieuwe link gebruikt is.
            Stuur de link alleen naar de gebruiker zelf.
          </p>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn color="primary" @click="resetLinkConfirmed">Link maken</v-btn>
          <v-btn @click="showConfirmLinkDialog = false">Annuleren</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Delete Confirmation Dialog -->
    <v-dialog v-model="showDeleteDialog" max-width="400px">
      <v-card>
        <v-card-title>Gebruiker verwijderen</v-card-title>
        <v-card-text>
          Weet je zeker dat je de gebruiker "{{ deleteUser?.username }}" wilt
          verwijderen?
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn :loading="loading" color="error" @click="deleteUserConfirmed">
            Verwijderen
          </v-btn>
          <v-btn @click="showDeleteDialog = false">Annuleren</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script setup lang="ts">
import type { ResetLink, User } from "~~/shared/types/User";
import type { Role } from "~~/shared/utils/roles";

useTitle("Gebruikers");

// Inloggen controleert admin.vue al; deze pagina is alleen voor admins.
definePageMeta({
  middleware: [
    function () {
      const { isAdmin } = useRoles();
      return isAdmin.value || "/admin";
    },
  ],
});

const { users, create, createResetLink, update, remove } = useUsersApi();
const showNewUserDialog = ref(false);
const showEditDialog = ref(false);
const showDeleteDialog = ref(false);
const loading = ref(false);
const deleteUser = ref<{ id: number; username: string } | null>(null);
const editedUser = ref<Pick<User, "id" | "username" | "name" | "role"> | null>(
  null,
);

const { showSuccess, showError } = useSnackbar();

const showResetLinkDialog = ref(false);
const shownResetLink = ref<(ResetLink & { username: string }) | null>(null);
const creatingLinkFor = ref<number | null>(null);

function showResetLink(username: string, link: ResetLink) {
  shownResetLink.value = { ...link, username };
  showResetLinkDialog.value = true;
}

const { user: currentUser } = useUserSession();

/** Voor je eigen account maak je geen link: dat gaat via 'Wachtwoord vergeten'. */
function isOwnAccount(user: User) {
  return String(user.id) === String(currentUser.value?.id);
}

// De server weigert een admin die een superadmin wijzigt; toon de knoppen dan niet.
const { isSuperadmin, getRoleInfo } = useRoles();

function roleLabel(role: string) {
  return getRoleInfo(role as Role)?.label ?? role;
}
function canManage(user: User) {
  return user.role !== "superadmin" || isSuperadmin.value;
}

const showConfirmLinkDialog = ref(false);
const linkUser = ref<User | null>(null);

function confirmResetLink(user: User) {
  linkUser.value = user;
  showConfirmLinkDialog.value = true;
}

async function resetLinkConfirmed() {
  showConfirmLinkDialog.value = false;
  if (linkUser.value) await newResetLink(linkUser.value);
}

async function newResetLink(user: User) {
  creatingLinkFor.value = user.id;
  try {
    showResetLink(user.username, await createResetLink(user.id));
  } catch (error) {
    console.error("Error creating reset link:", error);
    showError("Kon geen nieuwe link maken");
  } finally {
    creatingLinkFor.value = null;
  }
}

function formatExpiryDate(dateStr: string): string {
  return new Date(dateStr).toLocaleString("nl-NL", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

async function copyResetLink() {
  if (!shownResetLink.value) return;

  try {
    await navigator.clipboard.writeText(shownResetLink.value.resetLink);
    showSuccess("Link is gekopieerd naar het klembord");
  } catch (err) {
    console.error("Failed to copy link:", err);
    showError("Kon de link niet kopiëren");
  }
}

function editUser(user: User) {
  editedUser.value = {
    id: user.id,
    username: user.username,
    name: user.name,
    role: user.role,
  };
  showEditDialog.value = true;
}

/** De server legt bij 422 zelf uit waarom, bijvoorbeeld bij de laatste admin. */
function serverMessage(error: unknown): string | undefined {
  const { statusCode, data } = (error ?? {}) as {
    statusCode?: number;
    data?: { message?: string };
  };
  return statusCode === 422 ? data?.message : undefined;
}

function showSaveError(error: unknown) {
  const conflict = (error as { statusCode?: number })?.statusCode === 409;
  showError(
    conflict
      ? "Deze gebruikersnaam is al in gebruik"
      : (serverMessage(error) ?? "De gebruiker kon niet worden opgeslagen"),
  );
}

async function createUser(data: {
  username: string;
  name: string | null;
  role: string;
}) {
  loading.value = true;
  try {
    const { resetLink, reset_link_expires_at, mailSent, username } =
      await create(data);
    showNewUserDialog.value = false;
    showResetLink(username, {
      resetLink,
      expiresAt: reset_link_expires_at ?? "",
      mailSent,
    });
  } catch (error) {
    console.error("Error creating user:", error);
    showSaveError(error);
  } finally {
    loading.value = false;
  }
}

async function updateUser(data: {
  username: string;
  name: string | null;
  role: string;
}) {
  if (!editedUser.value) return;

  loading.value = true;
  try {
    await update(editedUser.value.id, data);
    showEditDialog.value = false;
    editedUser.value = null;
  } catch (error) {
    console.error("Error updating user:", error);
    showSaveError(error);
  } finally {
    loading.value = false;
  }
}

function confirmDelete(user: { id: number; username: string }) {
  deleteUser.value = user;
  showDeleteDialog.value = true;
}

async function deleteUserConfirmed() {
  if (!deleteUser.value) return;

  loading.value = true;
  try {
    await remove(deleteUser.value.id);
    showDeleteDialog.value = false;
    deleteUser.value = null;
  } catch (error) {
    console.error("Error deleting user:", error);
    showError(
      serverMessage(error) ?? "De gebruiker kon niet worden verwijderd",
    );
  } finally {
    loading.value = false;
  }
}
</script>
