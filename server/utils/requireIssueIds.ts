/**
 * Geeft de unieke id's uit het veld `ids` van een bulkverzoek. Iets anders dan
 * een niet-lege lijst met positieve gehele getallen geeft een 400.
 */
export function requireIssueIds(body: { ids?: unknown } | null | undefined) {
  const ids = Array.isArray(body?.ids) ? body.ids : [];
  if (
    ids.length === 0 ||
    !ids.every((id) => Number.isInteger(id) && (id as number) > 0)
  ) {
    throw createError({
      statusCode: 400,
      message: "ids must be a non-empty array of issue ids",
    });
  }
  return [...new Set(ids as number[])];
}
