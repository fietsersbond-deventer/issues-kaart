// Tests voor tags normaliseren en koppelen aan onderwerpen
// (server/utils/issueTags.ts). Gebruikt een echte, gemigreerde SQLite-database
// in het geheugen met de standaard testgebruikers en categorieën, plus één
// onderwerp met id 1.
import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  ensureTagMetadata,
  getTagMetadata,
  getTagsForIssueId,
  getTagsForIssueIds,
  MAX_TAGS_PER_ISSUE,
  normalizeTags,
  replaceTagsForIssue,
  setTagDescription,
} from "../server/utils/issueTags";
import { migratedDatabase, seed } from "./helpers/server";

// ---------------------------------------------------------------------------
// Hulpfuncties
// ---------------------------------------------------------------------------

const ISSUE_ID = 1;

let db: DatabaseSync;

beforeEach(async () => {
  db = await migratedDatabase();
  seed(db);
  db.prepare(
    "INSERT INTO issues (id, title, description, geometry, legend_id) VALUES (?, 'x', 'x', '{}', 1)",
  ).run(ISSUE_ID);
});
afterEach(() => db.close());

function setStoredTag(
  tag: string,
  fields: { label: string | null; icon?: string | null },
) {
  db.prepare("UPDATE tags SET label = ?, icon = ? WHERE tag = ?").run(
    fields.label,
    fields.icon ?? null,
    tag,
  );
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("tags normaliseren", () => {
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

describe("tagmetadata aanmaken en lezen", () => {
  it("maakt niets aan voor een lege lijst", () => {
    expect(ensureTagMetadata(db, [])).toEqual([]);
  });

  it("overschrijft een bestaand label niet", () => {
    ensureTagMetadata(db, ["bike"]);
    setStoredTag("bike", { label: "Bicycles" });

    ensureTagMetadata(db, ["bike"]);

    expect(getTagMetadata(db, ["bike"]).get("bike")).toMatchObject({
      tag: "bike",
      label: "Bicycles",
      description: null,
      icon: null,
    });
  });

  it("geeft voor een onbekende tag metadata met de tag als label", () => {
    expect(getTagMetadata(db, ["new"]).get("new")).toMatchObject({
      tag: "new",
      label: "new",
      description: null,
      icon: null,
    });
  });

  it("geeft een lege verzameling voor een lege lijst", () => {
    expect(getTagMetadata(db, []).size).toBe(0);
  });
});

describe("omschrijving van een tag wijzigen", () => {
  it("behoudt het icoon en valt bij een leeg label terug op de tag", () => {
    ensureTagMetadata(db, ["bike"]);
    setStoredTag("bike", { label: null, icon: "mdi-bike" });

    expect(setTagDescription(db, "bike", " Description ")).toBe("bike");
    expect(getTagMetadata(db, ["bike"]).get("bike")).toMatchObject({
      tag: "bike",
      label: "bike",
      icon: "mdi-bike",
      description: "Description",
    });
  });

  it("maakt een ontbrekende tag aan", () => {
    expect(setTagDescription(db, "new", null)).toBe("new");
    expect(getTagMetadata(db, ["new"]).get("new")?.id).toBeGreaterThan(0);
  });

  it("weigert een tag die na normaliseren leeg is", () => {
    expect(setTagDescription(db, "!!!", null)).toBeNull();
  });
});

describe("tags van een onderwerp", () => {
  it("vervangt de tags en geeft ze in invoervolgorde terug", () => {
    expect(
      replaceTagsForIssue(db, String(ISSUE_ID), ["Zebra", "Bike"]),
    ).toEqual(["zebra", "bike"]);
  });

  it("leest de tags van één onderwerp alfabetisch", () => {
    replaceTagsForIssue(db, ISSUE_ID, ["Zebra", "Bike"]);

    expect(getTagsForIssueId(db, ISSUE_ID)).toEqual(["bike", "zebra"]);
  });

  it("geeft per geldig id de tags, ook een lege lijst, en slaat ongeldige ids over", () => {
    replaceTagsForIssue(db, ISSUE_ID, ["Zebra", "Bike"]);

    expect([
      ...getTagsForIssueIds(db, [ISSUE_ID, "2", "invalid"]).entries(),
    ]).toEqual([
      [ISSUE_ID, ["bike", "zebra"]],
      [2, []],
    ]);
  });

  it("geeft een lege verzameling voor een lege lijst ids", () => {
    expect(getTagsForIssueIds(db, []).size).toBe(0);
  });

  it("verwijdert alle tags bij een lege lijst", () => {
    replaceTagsForIssue(db, ISSUE_ID, ["Zebra", "Bike"]);

    replaceTagsForIssue(db, ISSUE_ID, []);

    expect(getTagsForIssueId(db, ISSUE_ID)).toEqual([]);
  });
});
