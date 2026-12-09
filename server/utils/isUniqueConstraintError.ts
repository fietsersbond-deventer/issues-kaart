/** SQLITE_CONSTRAINT_UNIQUE: een rij botst met een UNIQUE-kolom of -index. */
const SQLITE_CONSTRAINT_UNIQUE = 2067;

/** Is dit de fout van node:sqlite als een waarde al bestaat? */
export function isUniqueConstraintError(error: unknown): boolean {
  return (
    error instanceof Error &&
    "errcode" in error &&
    error.errcode === SQLITE_CONSTRAINT_UNIQUE
  );
}
