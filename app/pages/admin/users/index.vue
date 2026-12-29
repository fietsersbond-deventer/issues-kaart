<template>
  <div>
    <v-card class="mb-4">
      <v-card-title class="d-flex align-center">
        <span>Gebruikers</span>
        <v-spacer />
        <v-btn color="primary" prepend-icon="mdi-plus" @click="showEdit(null)">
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
                  @click="showEdit(user)"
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
                    @click="showNewLink(user)"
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
                  @click="showDelete(user)"
                />
              </td>
              <td v-else />
            </tr>
          </tbody>
        </v-table>
      </v-card-text>
    </v-card>

    <UserEditDialog
      v-model:open="editOpen"
      :user="selectedUser"
      @saved="refreshUsers()"
      @created="onLinkCreated"
    />
    <UserDeleteDialog
      v-model:open="deleteOpen"
      :user="selectedUser"
      @deleted="refreshUsers()"
    />
    <UserNewLinkDialog
      v-model:open="newLinkOpen"
      :user="selectedUser"
      @created="onLinkCreated"
    />
    <UserResetLinkDialog v-model:open="linkOpen" :link="createdLink" />
  </div>
</template>

<script setup lang="ts">
import type { User, UserResetLink } from "~~/shared/types/User";
import type { Role } from "~~/shared/utils/roles";
import { formatExpiryDate } from "~/utils/formatExpiryDate";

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

const { data: users, refresh: refreshUsers } =
  useFetch<User[]>("/api/admin/users");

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

// De gebruiker waarvoor een dialoog open is of het laatst open was; null bij een nieuwe.
const selectedUser = ref<User | null>(null);
const editOpen = ref(false);
const deleteOpen = ref(false);
const newLinkOpen = ref(false);

function showEdit(user: User | null) {
  selectedUser.value = user;
  editOpen.value = true;
}

function showDelete(user: User) {
  selectedUser.value = user;
  deleteOpen.value = true;
}

function showNewLink(user: User) {
  selectedUser.value = user;
  newLinkOpen.value = true;
}

const createdLink = ref<UserResetLink | null>(null);
const linkOpen = ref(false);

function onLinkCreated(link: UserResetLink) {
  createdLink.value = link;
  linkOpen.value = true;
  refreshUsers();
}
</script>
