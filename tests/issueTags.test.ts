// Tests voor het opslaan van tagmetadata (server/utils/issueTags.ts) in een
// echte SQLite-database in het geheugen.
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createImportTag, setTagMetadata } from "../server/utils/issueTags";
import { migratedDatabase } from "./helpers/server";

// ---------------------------------------------------------------------------
// Hulpfuncties
// ---------------------------------------------------------------------------

let db: DatabaseSync;

/** De opgeslagen label, omschrijving en icoon van een tag. */
function storedMetadata(tag: string) {
  return db
    .prepare("SELECT label, description, icon FROM tags WHERE tag = ?")
    .get(tag);
}

afterEach(() => db.close());

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("tagmetadata instellen", () => {
  // Alleen de tabel `tags` is nodig, zonder de rest van het schema.
  beforeEach(() => {
    db = new DatabaseSync(":memory:");
    db.exec(
      `CREATE TABLE tags (
        tag TEXT PRIMARY KEY,
        label TEXT,
        description TEXT,
        icon TEXT
      )`,
    );
  });

  it("slaat label, omschrijving en icoon op", () => {
    setTagMetadata(db, "fiets", {
      label: "Fietsen",
      description: "Bestaande omschrijving",
      icon: "mdi-bike",
    });

    expect(storedMetadata("fiets")).toEqual({
      label: "Fietsen",
      description: "Bestaande omschrijving",
      icon: "mdi-bike",
    });
  });

  it("wist velden die expliciet op null worden gezet", () => {
    setTagMetadata(db, "fiets", {
      label: "Fietsen",
      description: "Omschrijving",
      icon: "mdi-bike",
    });

    setTagMetadata(db, "fiets", {
      label: null,
      description: "Omschrijving",
      icon: null,
    });

    expect(storedMetadata("fiets")).toEqual({
      label: null,
      description: "Omschrijving",
      icon: null,
    });
  });
});

describe("importtag maken", () => {
  // 14:30 UTC is 15:30 in Amsterdam (wintertijd, UTC+1).
  const NOW = new Date("2026-11-28T14:30:00Z");
  const IMPORT_TAG = "import-20261128-1530";
  const metadata = {
    label: "Import kaart.kmz",
    description: "Uit kaart.kmz",
  };

  beforeEach(async () => {
    db = await migratedDatabase();
  });

  it("noemt de tag naar datum en tijd in Amsterdam", () => {
    expect(createImportTag(db, metadata, NOW).tag).toBe(IMPORT_TAG);
  });

  it("maakt een tweede import in dezelfde minuut uniek met een volgnummer", () => {
    createImportTag(db, metadata, NOW);

    expect(createImportTag(db, metadata, NOW).tag).toBe(`${IMPORT_TAG}-2`);
  });

  it("slaat label en omschrijving op bij de nieuwe tag", () => {
    const { id, tag } = createImportTag(db, metadata, NOW);

    expect(
      db
        .prepare("SELECT id, label, description FROM tags WHERE tag = ?")
        .get(tag),
    ).toEqual({ id, ...metadata });
  });
});
