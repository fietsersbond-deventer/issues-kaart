<template>
  <v-layout>
    <v-navigation-drawer
      v-if="!isPrinting"
      permanent
      class="noprint"
      :width="256"
      :rail="mobile && !expanded"
    >
      <v-list v-if="mobile">
        <v-list-item
          :prepend-icon="expanded ? 'mdi-chevron-left' : 'mdi-menu'"
          :title="expanded ? 'Inklappen' : ''"
          :aria-label="expanded ? 'Menu inklappen' : 'Menu uitklappen'"
          @click="expanded = !expanded"
        />
      </v-list>
      <v-list @click="expanded = false">
        <v-list-item
          v-for="section in available"
          :key="section"
          :prepend-icon="ADMIN_SECTION_MENU[section].icon"
          :title="ADMIN_SECTION_MENU[section].title"
          :to="ADMIN_SECTION_MENU[section].path"
        />
      </v-list>
      <v-list @click="expanded = false">
        <v-list-item
          v-if="isAdmin"
          prepend-icon="mdi-account-group"
          title="Gebruikers"
          to="/admin/users"
        />
        <v-list-item
          v-if="isSuperadmin"
          prepend-icon="mdi-shield-account"
          title="Toegang"
          to="/admin/access"
        />
      </v-list>
    </v-navigation-drawer>

    <v-main>
      <v-container>
        <NuxtPage />
      </v-container>
    </v-main>
  </v-layout>
</template>

<script setup lang="ts">
import { useMediaQuery } from "@vueuse/core";
import { ADMIN_SECTION_MENU } from "~/utils/adminSectionMenu";

definePageMeta({
  navTitle: "Beheer",

  middleware: ["auth", "admin-section"],
});
useTitle("Beheer");
const { isAdmin, isSuperadmin } = useRoles();
const { available } = useAdminSections();

const isPrinting = useMediaQuery("print");

// On mobile the menu collapses to an icon rail that can be expanded.
const { mobile } = useVDisplay();
const expanded = ref(false);
</script>
