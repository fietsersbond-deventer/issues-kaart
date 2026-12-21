import { requireAdminSession } from "~~/server/utils/requireAdminSession";
import { getDb } from "~~/server/utils/db";

/**
 * De gebruikers, met de vervaldatum van een openstaande resetlink. De link
 * zelf wordt niet bewaard (alleen de hash) en kan hier dus niet getoond worden.
 */
export default defineEventHandler((event) => {
  requireAdminSession(event);

  return getDb()
    .prepare(
      `
      SELECT
        u.id,
        u.username,
        u.name,
        u.role,
        u.created_at,
        (
          SELECT MAX(prt.expires_at)
          FROM password_reset_tokens prt
          WHERE prt.user_id = u.id
            AND julianday(prt.expires_at) > julianday('now')
        ) AS reset_link_expires_at
      FROM users u
      ORDER BY u.created_at DESC
    `,
    )
    .all();
});
