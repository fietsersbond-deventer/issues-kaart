import type { ResetLink, User } from "~~/shared/types/User";
export const useUsersApi = () => {
  const { token } = useAuth();

  const headers = computed(() => ({
    "Content-Type": "application/json",
    Authorization: `Bearer ${token.value?.replace("Bearer ", "")}`,
  }));

  const { data: users, refresh: refreshUsers } = useFetch<User[]>(
    "/api/admin/users",
    {
      headers: headers.value,
    },
  );

  function refresh() {
    refreshUsers();
  }

  /** Maakt een gebruiker zonder wachtwoord; het resultaat bevat de link om er een in te stellen. */
  async function create(body: {
    username: string;
    name?: string | null;
    role?: string;
  }) {
    const user = await $fetch<User & { resetLink: string; mailSent: boolean }>(
      "/api/admin/users",
      {
        method: "POST",
        headers: headers.value,
        body,
      },
    );
    refresh();
    return user;
  }

  /**
   * Maakt een nieuwe resetlink waarmee de gebruiker zelf een wachtwoord
   * instelt, en mailt die. Een eerdere link van deze gebruiker werkt daarna
   * niet meer: er is per gebruiker steeds één geldige link.
   */
  async function createResetLink(id: number) {
    const result = await $fetch<ResetLink>(
      `/api/admin/users/${id}/reset-link`,
      {
        method: "POST",
        headers: headers.value,
      },
    );
    refresh();
    return result;
  }

  async function update(
    id: number,
    body: {
      username: string;
      name?: string | null;
      role: string;
    },
  ) {
    const user = await $fetch<User>(`/api/admin/users/${id}`, {
      method: "PATCH",
      headers: headers.value,
      body,
    });
    refresh();
    return user;
  }

  async function remove(id: number) {
    const result = await $fetch<{ success: boolean }>(
      `/api/admin/users/${id}`,
      {
        method: "DELETE",
        headers: headers.value,
      },
    );
    refresh();
    return result;
  }

  return {
    users,
    create,
    createResetLink,
    update,
    remove,
  };
};
