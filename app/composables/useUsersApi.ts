import type { ResetLink, User } from "~~/shared/types/User";

/** De verzoeken voor het gebruikersbeheer. Wie de lijst toont, ververst die zelf. */
export const useUsersApi = () => {
  /** Maakt een gebruiker zonder wachtwoord; het resultaat bevat de link om er een in te stellen. */
  function create(body: {
    username: string;
    name?: string | null;
    role?: string;
  }) {
    return $fetch<User & { resetLink: string; mailSent: boolean }>(
      "/api/admin/users",
      {
        method: "POST",
        body,
      },
    );
  }

  /**
   * Maakt een nieuwe resetlink waarmee de gebruiker zelf een wachtwoord
   * instelt, en mailt die. Een eerdere link van deze gebruiker werkt daarna
   * niet meer: er is per gebruiker steeds één geldige link.
   */
  function createResetLink(id: number) {
    return $fetch<ResetLink>(`/api/admin/users/${id}/reset-link`, {
      method: "POST",
    });
  }

  function update(
    id: number,
    body: {
      username: string;
      name?: string | null;
      role: string;
    },
  ) {
    return $fetch<User>(`/api/admin/users/${id}`, {
      method: "PATCH",
      body,
    });
  }

  function remove(id: number) {
    return $fetch<{ success: boolean }>(`/api/admin/users/${id}`, {
      method: "DELETE",
    });
  }

  return {
    create,
    createResetLink,
    update,
    remove,
  };
};
