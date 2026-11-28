import { createHash } from "node:crypto";

/**
 * Stores the version of each issue image (a hash of the first image data URL
 * in the description), so issue lists can build image URLs without reading
 * every description. Same logic as getImageVersion in
 * server/utils/extractImageUrl.ts; a migration cannot import TypeScript.
 */
export default function addIssueImageVersion(db) {
  db.exec("ALTER TABLE issues ADD COLUMN image_version TEXT");
  const rows = db.prepare("SELECT id, description FROM issues").iterate();
  const update = db.prepare("UPDATE issues SET image_version = ? WHERE id = ?");
  const updates = [];
  for (const row of rows) {
    const dataUrl =
      typeof row.description === "string"
        ? row.description.match(/<img[^>]+src=["'](data:[^"']+)["']/i)?.[1]
        : undefined;
    if (dataUrl) {
      updates.push([
        createHash("sha256").update(dataUrl).digest("hex"),
        row.id,
      ]);
    }
  }
  for (const [version, id] of updates) update.run(version, id);
}
