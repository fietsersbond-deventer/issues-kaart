import sanitizeHtml from "sanitize-html";

// Same as shared/utils/getPlainText.ts; a migration cannot import TypeScript.
function getPlainText(html) {
  return sanitizeHtml(html, {
    allowedTags: [],
    allowedAttributes: {},
    textFilter: (text) => `${text} `,
  }).trim();
}

/**
 * Stores the text of each comment without HTML, so searching does not match
 * the data of embedded images.
 */
export default function addCommentPlainText(db) {
  db.exec("BEGIN IMMEDIATE");
  try {
    db.exec(
      "ALTER TABLE comments ADD COLUMN plain_text TEXT NOT NULL DEFAULT ''",
    );
    const update = db.prepare(
      "UPDATE comments SET plain_text = ? WHERE id = ?",
    );
    for (const { id, body } of db
      .prepare("SELECT id, body FROM comments")
      .all()) {
      update.run(getPlainText(body), id);
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
