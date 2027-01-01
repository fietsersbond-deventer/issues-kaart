// De adressen in de sitemap.
// Echt: de route en een gemigreerde in-memory database.
// Mocks: de Nuxt/H3-laag (routeHarness uit helpers/server).
import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { routeHarness, migratedDatabase, seed } from "../helpers/server";

let db: DatabaseSync;
vi.mock("../../server/utils/db", () => ({ getDb: () => db }));
let harness: ReturnType<typeof routeHarness>;

beforeEach(async () => {
  harness = routeHarness();
  db = await migratedDatabase();
  seed(db);
});

afterEach(() => {
  db.close();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function insertIssue(title: string, slug: string) {
  db.prepare(
    "INSERT INTO issues (title, slug, description, geometry, category_id) VALUES (?, ?, '', '{}', 1)",
  ).run(title, slug);
}

describe("sitemap", () => {
  async function sitemapUrls() {
    const handler = (await import("../../server/api/sitemap/urls.get")).default;
    return handler(harness.event);
  }

  it("is leeg zonder onderwerpen", async () => {
    expect(await sitemapUrls()).toEqual([]);
  });

  it("noemt de kaartpagina van elk onderwerp, met een gecodeerde slug", async () => {
    insertIssue("First", "first");
    insertIssue("Special", "route & crossing");

    expect(await sitemapUrls()).toEqual([
      { loc: "/kaart/first" },
      { loc: "/kaart/route%20%26%20crossing" },
    ]);
  });

  it("slaat concepten (slug 'new') en onderwerpen zonder slug over", async () => {
    insertIssue("Draft", "new");
    insertIssue("Empty", "");

    expect(await sitemapUrls()).toEqual([]);
  });

  it("noemt een verwijderd onderwerp niet meer", async () => {
    insertIssue("First", "first");
    db.prepare("DELETE FROM issues WHERE slug = ?").run("first");

    expect(await sitemapUrls()).toEqual([]);
  });
});
