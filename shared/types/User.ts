export interface User {
  id: number;
  username: string;
  name: string | null;
  role: string;
  created_at: string;
  /** Vervaldatum van een openstaande link om het wachtwoord in te stellen; de link zelf wordt niet bewaard. */
  reset_link_expires_at?: string | null;
}

/** Een nieuwe link om het wachtwoord in te stellen. Wordt één keer getoond: de server bewaart alleen een hash. */
export interface ResetLink {
  resetLink: string;
  expiresAt: string;
  /** Of de link ook naar de gebruiker is gemaild. */
  mailSent: boolean;
}

/** Een nieuwe link met de gebruiker voor wie die is. */
export type UserResetLink = ResetLink & { username: string };
