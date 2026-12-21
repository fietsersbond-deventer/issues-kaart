// Types voor de sessie van nuxt-auth-utils.
declare module "#auth-utils" {
  interface User {
    id: number;
    username: string;
    name: string | null;
    role: string;
  }

  interface SecureSessionData {
    sessionToken: string;
  }
}

export {};

declare module "#app" {
  interface PageMeta {
    /** Waarheen een niet-ingelogde bezoeker gaat; anders het inlogscherm. */
    navigateUnauthenticatedTo?: string;
  }
}
