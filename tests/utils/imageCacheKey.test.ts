// De cachesleutel voor afbeeldingen van onderwerpen.
// Echt: een gemigreerde in-memory database. Mocks: getRequestHost van h3.
import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { migratedDatabase, seed } from "../helpers/server";

let db: DatabaseSync;
vi.mock("../../server/utils/db", () => ({ getDb: () => db }));
beforeEach(async () => {
  db = await migratedDatabase();
  seed(db);
});

afterEach(() => {
  db.close();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("cachesleutel voor afbeeldingen", () => {
  const IMAGE_PATH = "/api/issues/2/image?v=1";
  const THUMBNAIL_PATH = `${IMAGE_PATH}&width=300&height=300`;
  let headers: Record<string, string>;

  function setImageVersion(version: string) {
    db.prepare(
      "INSERT INTO issues (id, title, description, geometry, category_id, image_version) VALUES (2, 'x', '', '{}', 1, ?) " +
        "ON CONFLICT(id) DO UPDATE SET image_version = excluded.image_version",
    ).run(version);
  }

  beforeEach(() => {
    setImageVersion("versie-1");
    headers = { host: "a.example.test" };
    // Mock voor h3: X-Forwarded-Host gaat voor Host als de route daarom vraagt.
    vi.stubGlobal(
      "getRequestHost",
      (_event: unknown, opts?: { xForwardedHost?: boolean }) =>
        (opts?.xForwardedHost && headers["x-forwarded-host"]) || headers.host,
    );
  });

  async function cacheKey(path: string) {
    const { imageCacheKey } = await import("../../server/utils/imageCacheKey");
    return imageCacheKey({ path } as never);
  }

  it("is gelijk voor hetzelfde pad op dezelfde site", async () => {
    expect(await cacheKey(IMAGE_PATH)).toBe(await cacheKey(IMAGE_PATH));
  });

  it("verschilt per formaat", async () => {
    expect(await cacheKey(THUMBNAIL_PATH)).not.toBe(await cacheKey(IMAGE_PATH));
  });

  // Anders maakt elke verzonnen querystring een nieuwe entry in de cache.
  it("negeert de versie en andere parameters in de URL", async () => {
    expect(
      await cacheKey(
        "/api/issues/2/image?v=iets-anders&x=1&width=300&height=300",
      ),
    ).toBe(await cacheKey(THUMBNAIL_PATH));
    expect(await cacheKey("/api/issues/2/image")).toBe(
      await cacheKey(IMAGE_PATH),
    );
  });

  it("verandert als de afbeelding van het onderwerp verandert", async () => {
    const before = await cacheKey(THUMBNAIL_PATH);
    setImageVersion("versie-2");

    expect(await cacheKey(THUMBNAIL_PATH)).not.toBe(before);
  });

  it("verschilt per onderwerp", async () => {
    expect(await cacheKey("/api/issues/3/image?v=1")).not.toBe(
      await cacheKey(IMAGE_PATH),
    );
  });

  it("verschilt per site", async () => {
    const siteA = await cacheKey(IMAGE_PATH);
    headers.host = "b.example.test";

    expect(await cacheKey(IMAGE_PATH)).not.toBe(siteA);
  });

  it("negeert hoofdletters in de hostnaam", async () => {
    const siteA = await cacheKey(IMAGE_PATH);
    headers.host = "A.example.test";

    expect(await cacheKey(IMAGE_PATH)).toBe(siteA);
  });

  it("gebruikt achter een proxy de doorgegeven host, leesbaar in de sleutel", async () => {
    headers["x-forwarded-host"] = "c.example.test";

    // image_<host met _>_<8 tekens hash van host>_<16 tekens hash van pad>
    expect(await cacheKey(IMAGE_PATH)).toMatch(
      /^image_c_example_test_[0-9a-f]{8}_[0-9a-f]{16}$/,
    );
  });
});
