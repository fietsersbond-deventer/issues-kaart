export type User = {
  id: number;
  username: string;
  name: string | null;
  role: string;
  password_hash: string;
  created_at: Date;
};

/** De ingelogde gebruiker van een request of WebSocket-verbinding. */
export type SessionUser = Pick<User, "id" | "username" | "name" | "role">;
