import { getDb } from "~~/server/utils/db";

export function countSuperadmins(): number {
  const { n } = getDb()
    .prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'superadmin'")
    .get() as { n: number };
  return n;
}
