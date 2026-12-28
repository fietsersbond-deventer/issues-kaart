import type { DatabaseSync } from "node:sqlite";

/**
 * Voert `action` uit in één transactie en geeft het resultaat terug. Bij een
 * fout wordt alles teruggedraaid. `action` mag niet async zijn: de transactie
 * is dan al afgesloten voordat het werk klaar is.
 */
export function withTransaction<T>(db: DatabaseSync, action: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = action();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
