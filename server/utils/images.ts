import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { withTransaction } from "./withTransaction";

/** Zo lang blijft een foto bewaard die in geen enkele tekst meer staat. */
const KEEP_UNUSED_DAYS = 90;

/** Een base64-foto; de eerste groep is er alleen bij een Street View-blok. */
const EMBEDDED_IMAGE =
  /(<div[^>]+class="streetview-embed"[^>]*>\s*)?(<img[^>]*?\ssrc=")data:(image\/\w+);base64,([^"]+)/gi;
/** Een browser plakt een gekopieerde foto met het volledige adres. */
const ABSOLUTE_ADDRESS =
  /(<img[^>]*?\ssrc=")https?:\/\/[^/"]+(\/api\/images\/([0-9a-f]{64}))(?=")/gi;
const IMAGE_ADDRESS = /\/api\/images\/([0-9a-f]{64})/g;

function findImageHashes(html: string): string[] {
  return Array.from(html.matchAll(IMAGE_ADDRESS), (match) => match[1]!);
}

/**
 * Zet de base64-foto's uit opgeschoonde HTML in de database en geeft de HTML
 * terug met hun adres. Roep dit aan in de transactie die de tekst opslaat.
 */
export function storeImages(db: DatabaseSync, html: string): string {
  // Staat dezelfde foto ook los in een tekst, dan blijft het Street View.
  const insertImage = db.prepare(
    `INSERT INTO images (hash, mime_type, data, source) VALUES (?, ?, ?, ?)
     ON CONFLICT (hash) DO UPDATE SET source = COALESCE(source, excluded.source)`,
  );
  const imageExists = db.prepare("SELECT 1 FROM images WHERE hash = ?");
  return html
    .replace(
      EMBEDDED_IMAGE,
      (
        _,
        streetView: string | undefined,
        start: string,
        mimeType: string,
        base64: string,
      ) => {
        const data = Buffer.from(base64, "base64");
        const hash = createHash("sha256").update(data).digest("hex");
        const source = streetView ? "streetview" : null;
        insertImage.run(hash, mimeType.toLowerCase(), data, source);
        return `${streetView ?? ""}${start}/api/images/${hash}`;
      },
    )
    .replace(
      ABSOLUTE_ADDRESS,
      (found, start: string, address: string, hash: string) =>
        imageExists.get(hash) ? `${start}${address}` : found,
    );
}

/** Onthoudt welke foto's in dit onderwerp staan, ook als ze er later uit gaan. */
export function linkImagesToIssue(
  db: DatabaseSync,
  issueId: number,
  description: string,
) {
  // Een adres kan verwijzen naar een foto die al is opgeruimd.
  const linkImage = db.prepare(
    "INSERT OR IGNORE INTO issue_images (issue_id, image_hash) SELECT ?, hash FROM images WHERE hash = ?",
  );
  for (const hash of findImageHashes(description)) linkImage.run(issueId, hash);
}

/** De hashes van alle foto's die in een tekst op de site staan. */
function getUsedHashes(db: DatabaseSync): Set<string> {
  const texts = db
    .prepare(
      `SELECT description AS html FROM issues
       UNION ALL SELECT body FROM comments WHERE deleted_at IS NULL
       UNION ALL SELECT text FROM text`,
    )
    .all() as { html: string | null }[];
  return new Set(texts.flatMap(({ html }) => findImageHashes(html ?? "")));
}

/** De hashes van bewaarde foto's die uit de tekst van dit onderwerp zijn gehaald. */
export function getRemovedImages(db: DatabaseSync, issueId: number): string[] {
  const linked = db
    .prepare(
      `SELECT image_hash AS hash, description FROM issue_images
       JOIN issues ON issues.id = issue_id
       WHERE issue_id = ? ORDER BY issue_images.rowid`,
    )
    .all(issueId) as { hash: string; description: string | null }[];
  const shown = findImageHashes(linked[0]?.description ?? "");
  return linked.map(({ hash }) => hash).filter((hash) => !shown.includes(hash));
}

/**
 * Haalt een weggehaalde foto definitief weg bij dit onderwerp. De foto zelf
 * blijft bestaan zolang een ander onderwerp of een andere tekst hem nodig heeft.
 * Geeft false als de foto niet bij de weggehaalde foto's van dit onderwerp hoort.
 */
export function deleteRemovedImage(
  db: DatabaseSync,
  issueId: number,
  hash: string,
): boolean {
  return withTransaction(db, () => {
    if (!getRemovedImages(db, issueId).includes(hash)) return false;

    db.prepare(
      "DELETE FROM issue_images WHERE issue_id = ? AND image_hash = ?",
    ).run(issueId, hash);
    if (!getUsedHashes(db).has(hash)) {
      db.prepare(
        `DELETE FROM images WHERE hash = ?
         AND NOT EXISTS (SELECT 1 FROM issue_images WHERE image_hash = hash)`,
      ).run(hash);
    }
    return true;
  });
}

/**
 * Verwijdert een foto die in geen enkele tekst meer staat, ook uit de
 * verwijderde foto's van onderwerpen. Geeft false als hij nog gebruikt wordt.
 */
export function deleteUnusedImage(db: DatabaseSync, hash: string): boolean {
  return withTransaction(db, () => {
    if (getUsedHashes(db).has(hash)) return false;
    return (
      db.prepare("DELETE FROM images WHERE hash = ?").run(hash).changes > 0
    );
  });
}

/**
 * Zoekt in alle teksten welke foto's nog gebruikt worden, houdt bij sinds
 * wanneer een foto ongebruikt is en verwijdert hem na 90 dagen.
 */
export function cleanUpImages(db: DatabaseSync, now = new Date()) {
  const keepSince = new Date(now);
  keepSince.setUTCDate(keepSince.getUTCDate() - KEEP_UNUSED_DAYS);

  withTransaction(db, () => {
    const used = getUsedHashes(db);
    const markUsed = db.prepare(
      "UPDATE images SET unused_since = NULL WHERE hash = ?",
    );
    const markUnused = db.prepare(
      "UPDATE images SET unused_since = COALESCE(unused_since, ?) WHERE hash = ?",
    );
    const images = db.prepare("SELECT hash FROM images").all() as {
      hash: string;
    }[];
    for (const { hash } of images) {
      if (used.has(hash)) markUsed.run(hash);
      else markUnused.run(now.toISOString(), hash);
    }
    db.prepare("DELETE FROM images WHERE unused_since < ?").run(
      keepSince.toISOString(),
    );
  });
}
