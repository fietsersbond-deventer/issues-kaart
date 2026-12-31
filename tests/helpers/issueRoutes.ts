// Gedeelde opzet voor de tests van onderwerpen (issues) en reacties.
//
// Echt: de route-handlers, de SQL, de server-events en een gemigreerde
// in-memory database met een beheerder ("Test Admin", id 1), een gewone
// gebruiker ("Test User", id 2) en twee categorieën (1 "Routes", 2 "Parking").
// Nep: de Nuxt/H3-laag (routeHarness). De test vult params, query en body zelf
// in; standaard is de beheerder ingelogd. Alle uitgezonden server-events worden
// opgevangen in `events`.
//
// Een testbestand roept setupIssueRoutes() aan en laat getDb zelf met vi.mock
// de `context.db` van deze helper teruggeven.
import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { getEmitter } from "../../server/utils/getEmitter";
import { afterEach, beforeEach, vi } from "vitest";
import { type admin, routeHarness, migratedDatabase, seed } from "./server";

/** De database en het nep-verzoek van de lopende test. */
export const context = {} as {
  db: DatabaseSync;
  harness: ReturnType<typeof routeHarness>;
};

export const geometry = { type: "Point", coordinates: [6.1, 52.2] };

/** "hello" als PNG-data-URL; de inhoud doet er voor deze routes niet toe. */
export const IMAGE_DATA_URL = "data:image/png;base64,aGVsbG8=";
export const OTHER_IMAGE_DATA_URL = "data:image/png;base64,bmV3";

/** De afbeeldingsversie is de SHA-256-hash van de foto zelf. */
export function imageVersion(dataUrl: string) {
  const data = Buffer.from(dataUrl.split(",")[1]!, "base64");
  return createHash("sha256").update(data).digest("hex");
}

/** Het adres waarmee een opgeslagen foto in de tekst staat. */
export function imageAddress(dataUrl = IMAGE_DATA_URL) {
  return `/api/images/${imageVersion(dataUrl)}`;
}

export function imageUrl(issueId: number, dataUrl = IMAGE_DATA_URL) {
  return `/api/issues/${issueId}/image?v=${imageVersion(dataUrl)}`;
}

/**
 * Beschrijving van een standaardonderwerp: tekst, een afbeelding en een
 * script dat bij het opslaan verwijderd moet worden.
 */
const DESCRIPTION = `<p>Safe crossing</p><img src="${IMAGE_DATA_URL}"><script>bad()</script>`;
/** De tags worden genormaliseerd en ontdubbeld tot "cafe" en "bike". */
const RAW_TAGS = [" Café ", "cafe", "Bike"];
export const DEFAULT_TITLE = "Safe cycle route";

/** Een gebruiker die geen auteur en geen beheerder is. */
export const otherUser = {
  id: 99,
  username: "other",
  name: "Other User",
  role: "contributor",
};
export const secondAdmin = {
  id: 98,
  username: "admin2",
  name: "Admin Two",
  role: "admin",
};

// ---------------------------------------------------------------------------
// Hulpfuncties
// ---------------------------------------------------------------------------

export const routes = {} as {
  create: typeof import("../../server/api/issues/index.post").default;
  update: typeof import("../../server/api/issues/[id].patch").default;
  remove: typeof import("../../server/api/issues/[id].delete").default;
  updateMany: typeof import("../../server/api/issues/bulk-update.post").default;
  removeMany: typeof import("../../server/api/issues/bulk-delete.post").default;
  get: typeof import("../../server/api/issues/[id].get").default;
  checkSlug: typeof import("../../server/api/issues/slug.post").default;
  list: typeof import("../../server/api/issues/index.get").default;
  search: typeof import("../../server/api/issues/search.get").default;
  searchLocations: typeof import("../../server/api/issues/search-locations.get").default;
  print: typeof import("../../server/api/issues/print.get").default;
  updatedBy: typeof import("../../server/api/issues/[id]/updated-by.get").default;
  removedImages: typeof import("../../server/api/issues/[id]/removed-images/index.get").default;
  deleteRemovedImage: typeof import("../../server/api/issues/[id]/removed-images/[hash].delete").default;
};
export const commentRoutes = {} as {
  create: typeof import("../../server/api/issues/[id]/comments/index.post").default;
  list: typeof import("../../server/api/issues/[id]/comments/index.get").default;
  update: typeof import("../../server/api/comments/[id].patch").default;
  remove: typeof import("../../server/api/comments/[id].delete").default;
};

const EVENT_NAMES = [
  "issue:created",
  "issue:modified",
  "issue:deleted",
  "issues:modified",
  "issues:deleted",
  "comment:created",
  "comment:modified",
  "comment:deleted",
  "tags:changed",
] as const;
type EventName = (typeof EVENT_NAMES)[number];

/** Alle server-events van deze test, op volgorde. */
export const events: { name: EventName; payload: unknown }[] = [];

export function lastEvent() {
  return events.at(-1);
}

export function eventsNamed(name: EventName) {
  return events.filter((event) => event.name === name);
}

/** Zet voor elke test in dit bestand de database, routes en events klaar. */
export function setupIssueRoutes() {
  beforeEach(async () => {
    context.harness = routeHarness();
    context.db = await migratedDatabase();
    seed(context.db);
    Object.assign(routes, {
      create: (await import("../../server/api/issues/index.post")).default,
      update: (await import("../../server/api/issues/[id].patch")).default,
      remove: (await import("../../server/api/issues/[id].delete")).default,
      updateMany: (await import("../../server/api/issues/bulk-update.post"))
        .default,
      removeMany: (await import("../../server/api/issues/bulk-delete.post"))
        .default,
      get: (await import("../../server/api/issues/[id].get")).default,
      checkSlug: (await import("../../server/api/issues/slug.post")).default,
      list: (await import("../../server/api/issues/index.get")).default,
      search: (await import("../../server/api/issues/search.get")).default,
      searchLocations: (
        await import("../../server/api/issues/search-locations.get")
      ).default,
      print: (await import("../../server/api/issues/print.get")).default,
      updatedBy: (await import("../../server/api/issues/[id]/updated-by.get"))
        .default,
      removedImages: (
        await import("../../server/api/issues/[id]/removed-images/index.get")
      ).default,
      deleteRemovedImage: (
        await import("../../server/api/issues/[id]/removed-images/[hash].delete")
      ).default,
    } satisfies typeof routes);
    Object.assign(commentRoutes, {
      create: (await import("../../server/api/issues/[id]/comments/index.post"))
        .default,
      list: (await import("../../server/api/issues/[id]/comments/index.get"))
        .default,
      update: (await import("../../server/api/comments/[id].patch")).default,
      remove: (await import("../../server/api/comments/[id].delete")).default,
    } satisfies typeof commentRoutes);
    events.length = 0;
    for (const name of EVENT_NAMES)
      getEmitter().on(name, (payload: unknown) =>
        events.push({ name, payload }),
      );
  });

  afterEach(() => {
    getEmitter().removeAllListeners();
    context.db.close();
    vi.unstubAllGlobals();
  });
}

export function setUser(user: Record<string, unknown> | null) {
  context.harness.event.context.user = user as typeof admin | null;
}

/** Zet het id in de route-URL (`[id]`). */
export function setId(id: number | string | undefined) {
  context.harness.input.params.id = id === undefined ? undefined : String(id);
}

export function setBody(body: unknown) {
  context.harness.input.body = body as Record<string, unknown>;
}

export function setQuery(query: Record<string, unknown>) {
  context.harness.input.query = query;
}

/**
 * Maakt een onderwerp aan met de standaardbeschrijving, -tags en -geometrie,
 * en zet het id in de route-URL voor de volgende aanroep.
 */
export async function createIssue(title = DEFAULT_TITLE) {
  setBody({
    title,
    description: DESCRIPTION,
    category_id: 1,
    geometry,
    tags: RAW_TAGS,
  });
  const issue = await routes.create(context.harness.event);
  setId(issue.id);
  return issue;
}

/** Een volledige, geldige body voor aanmaken of wijzigen. */
export function validIssueBody(overrides: Record<string, unknown> = {}) {
  return {
    title: "x",
    description: "x",
    geometry,
    category_id: 1,
    ...overrides,
  };
}

export async function updateIssue(body: Record<string, unknown>) {
  setBody(body);
  return routes.update(context.harness.event);
}

export function issueCount() {
  return context.db.prepare("SELECT COUNT(*) AS count FROM issues").get()!
    .count;
}

export function storedColumn(issueId: number, column: string) {
  return context.db
    .prepare(`SELECT ${column} AS value FROM issues WHERE id = ?`)
    .get(issueId)!.value;
}

/** Zet de laatste wijziging terug naar 2000, zodat dit onderwerp het oudste is. */
export function makeOldest(issueId: number) {
  context.db
    .prepare(
      "UPDATE issues SET updated_at = '2000-01-01 00:00:00' WHERE id = ?",
    )
    .run(issueId);
}

export async function search(query: Record<string, unknown> = {}) {
  setQuery(query);
  return routes.search(context.harness.event);
}

type ListItem = Record<string, unknown> & { id: number };

export async function list(query: Record<string, unknown> = {}) {
  setQuery(query);
  return (await routes.list(context.harness.event)) as ListItem[];
}

/** De afbeeldings-URL zoals ophalen, de lijst en de zoekresultaten die tonen. */
export async function imageUrlsShown() {
  const shownByGet = (await routes.get(context.harness.event)).imageUrl;
  const [listed] = await list();
  const [found] = (await search()).items;
  return {
    get: shownByGet,
    list: listed!.imageUrl,
    search: found!.imageUrl,
  };
}

/** De reactie zoals die in de database staat, of null. */
export async function storedComment(id: number) {
  const { getCommentById } = await import("../../server/utils/comments");
  return getCommentById(context.db, id);
}

/** Plaatst een reactie bij een onderwerp en geeft die terug. */
export async function addComment(issueId: number, body: string) {
  setId(issueId);
  setBody({ body });
  return commentRoutes.create(context.harness.event);
}
