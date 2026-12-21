import { getDb } from "~~/server/utils/db";

export function countAdmins(): number {
  const { n } = getDb()
    .prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'")
    .get() as { n: number };
  return n;
}
