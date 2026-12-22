import {
  ADMIN_SECTIONS,
  type AdminSection,
} from "~~/shared/utils/adminSections";

/** De open onderdelen, met de gebruiker voor wie ze zijn opgehaald. */
interface LoadedSections {
  userId: string;
  openToUsers: AdminSection[];
}

/**
 * De beheeronderdelen die de ingelogde gebruiker mag gebruiken: een admin
 * alles, een gewone gebruiker wat een superadmin open heeft gezet. De globale
 * middleware admin-sections roept load aan; dat haalt één keer per gebruiker
 * op, en iedereen leest daarna dezelfde state.
 */
export function useAdminSections() {
  const { loggedIn, user } = useUserSession();
  const { isAdmin } = useRoles();
  const loaded = useState<LoadedSections | null>("admin-sections", () => null);

  const openToUsers = computed(() => loaded.value?.openToUsers ?? []);
  const available = computed<AdminSection[]>(() =>
    ADMIN_SECTIONS.filter(
      (section) => isAdmin.value || openToUsers.value.includes(section),
    ),
  );
  const hasAdminAccess = computed(() => available.value.length > 0);

  async function load() {
    if (!loggedIn.value) return;
    const userId = String(user.value?.id);
    if (loaded.value?.userId === userId) return;
    // Mislukt ophalen mag navigeren niet blokkeren; de volgende keer opnieuw.
    try {
      const sections = await useRequestFetch()<AdminSection[]>(
        "/api/admin/sections",
      );
      loaded.value = { userId, openToUsers: sections };
    } catch {
      return;
    }
  }

  async function setOpenToUsers(sections: AdminSection[]) {
    const saved = await $fetch<AdminSection[]>("/api/admin/sections", {
      method: "PUT",
      body: { openToUsers: sections },
    });
    loaded.value = { userId: String(user.value?.id), openToUsers: saved };
  }

  return { available, openToUsers, hasAdminAccess, load, setOpenToUsers };
}
