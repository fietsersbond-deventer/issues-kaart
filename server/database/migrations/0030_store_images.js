import { createHash } from "node:crypto";

/** Een base64-foto; de eerste groep is er alleen bij een Street View-blok. */
const EMBEDDED_IMAGE =
  /(<div[^>]+class="streetview-embed"[^>]*>\s*)?(<img[^>]*?\ssrc=["'])data:(image\/\w+);base64,([^"']+)/gi;
const FIRST_IMAGE = /<img[^>]*?\ssrc=["']\/api\/images\/([0-9a-f]{64})/i;

/**
 * Verplaatst de base64-foto's uit onderwerpen en opmerkingen naar een eigen
 * tabel. In de tekst blijft het adres van de foto staan.
 */
export default function storeImages(db) {
  db.exec(`
    CREATE TABLE images (
      hash TEXT PRIMARY KEY, -- SHA-256 van data
      mime_type TEXT NOT NULL,
      data BLOB NOT NULL,
      -- 'streetview': tonen met "© Google"; anders NULL
      source TEXT CHECK (source = 'streetview'),
      unused_since TEXT -- sinds wanneer de foto in geen enkele tekst meer staat
    );
    -- In welke onderwerpen een foto staat of heeft gestaan.
    CREATE TABLE issue_images (
      issue_id INTEGER NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
      image_hash TEXT NOT NULL REFERENCES images(hash) ON DELETE CASCADE,
      PRIMARY KEY (issue_id, image_hash)
    );
    CREATE INDEX idx_issue_images_image_hash ON issue_images(image_hash);
  `);
  // Staat dezelfde foto ook los in een tekst, dan blijft het Street View.
  const insertImage = db.prepare(
    `INSERT INTO images (hash, mime_type, data, source) VALUES (?, ?, ?, ?)
     ON CONFLICT (hash) DO UPDATE SET source = COALESCE(source, excluded.source)`,
  );
  const linkImage = db.prepare(
    "INSERT OR IGNORE INTO issue_images (issue_id, image_hash) VALUES (?, ?)",
  );
  const updateIssue = db.prepare(
    "UPDATE issues SET description = ?, image_version = ? WHERE id = ?",
  );
  const updateComment = db.prepare("UPDATE comments SET body = ? WHERE id = ?");

  /** Slaat de foto's uit de tekst op; `null` als er geen in staan. */
  function extractImages(html) {
    const hashes = [];
    const text = (html ?? "").replace(
      EMBEDDED_IMAGE,
      (_, streetView, start, mimeType, base64) => {
        const data = Buffer.from(base64, "base64");
        const hash = createHash("sha256").update(data).digest("hex");
        const source = streetView ? "streetview" : null;
        insertImage.run(hash, mimeType.toLowerCase(), data, source);
        hashes.push(hash);
        return `${streetView ?? ""}${start}/api/images/${hash}`;
      },
    );
    return hashes.length ? { text, hashes } : null;
  }

  const issues = db.prepare("SELECT id, description FROM issues").all();
  for (const { id, description } of issues) {
    const extracted = extractImages(description);
    if (!extracted) continue;
    const { text, hashes } = extracted;
    updateIssue.run(text, text.match(FIRST_IMAGE)?.[1] ?? null, id);
    for (const hash of hashes) linkImage.run(id, hash);
  }
  const comments = db.prepare("SELECT id, body FROM comments").all();
  for (const { id, body } of comments) {
    const extracted = extractImages(body);
    if (extracted) updateComment.run(extracted.text, id);
  }
}
