<template>
  <v-card>
    <v-card-title>Toegang</v-card-title>
    <v-card-text>
      <p class="mb-4">
        Kies welke onderdelen van beheer gewone gebruikers mogen gebruiken.
        Beheerders en superadmins mogen altijd alles.
      </p>
      <v-switch
        v-for="section in ADMIN_SECTIONS"
        :key="section"
        :label="ADMIN_SECTION_MENU[section].title"
        :model-value="openToUsers.includes(section)"
        :disabled="saving"
        color="primary"
        hide-details
        @update:model-value="(open) => setOpen(section, !!open)"
      />
    </v-card-text>
  </v-card>
</template>

<script setup lang="ts">
import {
  ADMIN_SECTIONS,
  type AdminSection,
} from "~~/shared/utils/adminSections";
import { ADMIN_SECTION_MENU } from "~/utils/adminSectionMenu";

// Inloggen controleert admin.vue al; deze pagina is alleen voor superadmins.
definePageMeta({
  middleware: [
    function () {
      const { isSuperadmin } = useRoles();
      return isSuperadmin.value || "/admin";
    },
  ],
});
useTitle("Toegang");

const { openToUsers, setOpenToUsers } = useAdminSections();
const { showError } = useSnackbar();
// Elke klik stuurt de hele set; een tweede klik tijdens het opslaan zou de
// eerste ongedaan maken.
const saving = ref(false);

async function setOpen(section: AdminSection, open: boolean) {
  const sections = ADMIN_SECTIONS.filter((each) =>
    each === section ? open : openToUsers.value.includes(each),
  );
  saving.value = true;
  try {
    await setOpenToUsers(sections);
  } catch {
    showError("Toegang kon niet worden opgeslagen");
  } finally {
    saving.value = false;
  }
}
</script>
