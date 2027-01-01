// Gedeelde opzet voor de routes die foto's van onderwerpen tonen.
//
// Echt: de route-handlers, sharp en een gemigreerde in-memory database. Mocks: de
// Nuxt/H3-laag (routeHarness); responseheaders zijn terug te lezen met
// responseHeader().
//
// Een testbestand roept setupIssueImages() aan en laat getDb zelf met vi.mock de
// `context.db` van deze helper teruggeven.
import sharp from "sharp";
import type { DatabaseSync } from "node:sqlite";
import { prepareIssueDescription } from "../../server/utils/prepareIssueDescription";
import { afterEach, beforeEach, vi } from "vitest";
import { routeHarness, migratedDatabase, seed } from "./server";

/** De twee formaten die de app opvraagt (zie shared/utils/imageVariants.ts). */
export const THUMBNAIL = { width: "300", height: "300" };
export const SOCIAL_PREVIEW = {
  width: "1200",
  height: "630",
  maxBytes: "1000000",
};
/** "hello" als base64: geldige base64, maar geen echte afbeelding. */
export const NOT_AN_IMAGE = "data:image/png;base64,aGVsbG8=";
const ISSUE_ID = "1";

export function solidPng(width: number, height: number, background: string) {
  return sharp({ create: { width, height, channels: 3, background } })
    .png()
    .toBuffer();
}

/** De database en de mock-request van de lopende test. */
export const context = {} as {
  db: DatabaseSync;
  harness: ReturnType<typeof routeHarness>;
};

/** Zet voor elke test in dit bestand een nieuwe database klaar. */
export function setupIssueImages() {
  beforeEach(async () => {
    context.harness = routeHarness();
    context.db = await migratedDatabase();
    seed(context.db);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    context.db.close();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
}

/** Maakt issue 1 aan, of werkt de beschrijving bij als het al bestaat. */
export function setIssueDescription(html: string) {
  const { description, image_version } = prepareIssueDescription(
    context.db,
    html,
  );
  context.db
    .prepare(
      "INSERT INTO issues (id, title, description, image_version, geometry, category_id) VALUES (1, 'x', ?, ?, '{}', 1) " +
        "ON CONFLICT(id) DO UPDATE SET description = excluded.description, image_version = excluded.image_version",
    )
    .run(description, image_version);
}

export function setIssueImage(png: Buffer) {
  setIssueDescription(
    `<img src="data:image/png;base64,${png.toString("base64")}">`,
  );
}

/** Vraagt de afbeelding van issue 1 op met deze queryparameters. */
export async function requestImage(query: Record<string, string> = {}) {
  const handler = (await import("../../server/api/issues/[id]/image.get"))
    .default;
  context.harness.input.params.id = ISSUE_ID;
  context.harness.input.query = query;
  return handler(context.harness.event);
}

/** Afmetingen en formaat van een afbeelding. */
export async function imageInfo(image: Buffer | undefined) {
  const { width, height, format } = await sharp(image).metadata();
  return { width, height, format };
}

export function responseHeader(name: string) {
  return context.harness.responseHeaders.get(name);
}
