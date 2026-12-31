// Tags normaliseren, opslaan en koppelen aan onderwerpen, in een echte
// SQLite-database in het geheugen.
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createImportTag,
  ensureTagMetadata,
  getTagsForIssueId,
  getTagsForIssueIds,
  MAX_TAGS_PER_ISSUE,
  normalizeTags,
  replaceTagsForIssue,
  setTagMetadata,
} from "../../server/utils/issueTags";
import { migratedDatabase, seed } from "../helpers/server";

const ISSUE_ID = 1;

let db: DatabaseSync;

afterEach(() => db.close());

/** De opgeslagen label, omschrijving en icoon van een tag. */
function storedMetadata(tag: string) {
  return db
    .prepare("SELECT label, description, icon FROM tags WHERE tag = ?")
    .get(tag);
}

/** Een database met de standaardgegevens en onderwerp 1. */
function useDatabaseWithIssue() {
  beforeEach(async () => {
    db = await migratedDatabase();
    seed(db);
    db.prepare(
      "INSERT INTO issues (id, title, description, geometry, category_id) VALUES (?, 'x', 'x', '{}', 1)",
    ).run(ISSUE_ID);
  });
}

describe("tagmetadata instellen", () => {
  // Alleen de tabel `tags` is nodig, zonder de rest van het schema.
  beforeEach(() => {
    db = new DatabaseSync(":memory:");
    db.exec(
      `CREATE TABLE tags (
        tag TEXT PRIMARY KEY,
        label TEXT,
        description TEXT,
        icon TEXT,
        internal INTEGER
      )`,
    );
  });

  it("slaat label, omschrijving en icoon op", () => {
    setTagMetadata(db, "fiets", {
      label: "Fietsen",
      description: "Bestaande omschrijving",
      icon: "mdi-bike",
      internal: false,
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
      internal: false,
    });

    setTagMetadata(db, "fiets", {
      label: null,
      description: "Omschrijving",
      icon: null,
      internal: false,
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

  it("maakt de tag intern", () => {
    const { tag } = createImportTag(db, metadata, NOW);

    expect(
      db.prepare("SELECT internal FROM tags WHERE tag = ?").get(tag),
    ).toEqual({ internal: 1 });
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

describe("tags normaliseren", () => {
  useDatabaseWithIssue();

  it("geeft een lege lijst als de invoer geen lijst is", () => {
    expect(normalizeTags(null)).toEqual([]);
  });

  it("maakt slugs, laat ongeldige tags weg en ontdubbelt", () => {
    // "Café" en " cafe " worden allebei "cafe"; null en "!!!" vallen weg.
    expect(normalizeTags(["Café", " cafe ", null, "!!!", "Bike"])).toEqual([
      "cafe",
      "bike",
    ]);
  });

  it("zet speciale letters om naar gewone letters", () => {
    expect(normalizeTags([" L'été & Æther "])).toEqual(["l-ete-aether"]);
  });

  it(`houdt maximaal ${MAX_TAGS_PER_ISSUE} tags over`, () => {
    const tags = Array.from(
      { length: MAX_TAGS_PER_ISSUE + 10 },
      (_, i) => `tag-${i}`,
    );
    expect(normalizeTags(tags)).toHaveLength(MAX_TAGS_PER_ISSUE);
  });
});

describe("tagmetadata aanmaken", () => {
  useDatabaseWithIssue();

  it("maakt niets aan voor een lege lijst", () => {
    expect(ensureTagMetadata(db, [])).toEqual([]);
  });

  it("overschrijft een bestaand label niet", () => {
    ensureTagMetadata(db, ["bike"]);
    db.exec("UPDATE tags SET label = 'Bicycles' WHERE tag = 'bike'");

    ensureTagMetadata(db, ["bike"]);

    expect(
      db.prepare("SELECT label FROM tags WHERE tag = 'bike'").get(),
    ).toEqual({ label: "Bicycles" });
  });
});

describe("tags van een onderwerp", () => {
  useDatabaseWithIssue();

  it("vervangt de tags en geeft ze in invoervolgorde terug", () => {
    expect(
      replaceTagsForIssue(db, String(ISSUE_ID), ["Zebra", "Bike"]),
    ).toEqual(["zebra", "bike"]);
  });

  it("leest de tags van één onderwerp alfabetisch", () => {
    replaceTagsForIssue(db, ISSUE_ID, ["Zebra", "Bike"]);

    expect(
      getTagsForIssueId(db, ISSUE_ID, { includeInternalTags: true }),
    ).toEqual(["bike", "zebra"]);
  });

  it("geeft per geldig id de tags, ook een lege lijst, en slaat ongeldige ids over", () => {
    replaceTagsForIssue(db, ISSUE_ID, ["Zebra", "Bike"]);

    expect([
      ...getTagsForIssueIds(db, [ISSUE_ID, "2", "invalid"], {
        includeInternalTags: true,
      }).entries(),
    ]).toEqual([
      [ISSUE_ID, ["bike", "zebra"]],
      [2, []],
    ]);
  });

  it("geeft een lege verzameling voor een lege lijst ids", () => {
    expect(getTagsForIssueIds(db, [], { includeInternalTags: true }).size).toBe(
      0,
    );
  });

  it("verwijdert alle tags bij een lege lijst", () => {
    replaceTagsForIssue(db, ISSUE_ID, ["Zebra", "Bike"]);

    replaceTagsForIssue(db, ISSUE_ID, []);

    expect(
      getTagsForIssueId(db, ISSUE_ID, { includeInternalTags: true }),
    ).toEqual([]);
  });
});
