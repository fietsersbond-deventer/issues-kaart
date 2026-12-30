// Routes voor onderwerpen (issues) en reacties.
//
// Echt: de route-handlers, de SQL, de server-events en een gemigreerde
// in-memory database met een beheerder ("Test Admin", id 1), een gewone
// gebruiker ("Test User", id 2) en twee categorieën (1 "Routes", 2 "Parking").
// Nep: de Nuxt/H3-laag (routeHarness uit helpers/server). De test vult params,
// query en body zelf in; standaard is de beheerder ingelogd. Alle uitgezonden
// server-events worden opgevangen in `events`.
import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  admin,
  member,
  migratedDatabase,
  routeHarness,
  seed,
} from "./helpers/server";
import { getEmitter } from "../server/utils/getEmitter";
import { cleanUpImages } from "../server/utils/images";

let db: DatabaseSync;
vi.mock("../server/utils/db", () => ({ getDb: () => db }));

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

const geometry = { type: "Point", coordinates: [6.1, 52.2] };

/** "hello" als PNG-data-URL; de inhoud doet er voor deze routes niet toe. */
const IMAGE_DATA_URL = "data:image/png;base64,aGVsbG8=";
const OTHER_IMAGE_DATA_URL = "data:image/png;base64,bmV3";

/** De afbeeldingsversie is de SHA-256-hash van de foto zelf. */
function imageVersion(dataUrl: string) {
  const data = Buffer.from(dataUrl.split(",")[1]!, "base64");
  return createHash("sha256").update(data).digest("hex");
}

/** Het adres waarmee een opgeslagen foto in de tekst staat. */
function imageAddress(dataUrl = IMAGE_DATA_URL) {
  return `/api/images/${imageVersion(dataUrl)}`;
}

function imageUrl(issueId: number, dataUrl = IMAGE_DATA_URL) {
  return `/api/issues/${issueId}/image?v=${imageVersion(dataUrl)}`;
}

/**
 * Beschrijving van een standaardonderwerp: tekst, een afbeelding en een
 * script dat bij het opslaan verwijderd moet worden.
 */
const DESCRIPTION = `<p>Safe crossing</p><img src="${IMAGE_DATA_URL}"><script>bad()</script>`;
/** De tags worden genormaliseerd en ontdubbeld tot "cafe" en "bike". */
const RAW_TAGS = [" Café ", "cafe", "Bike"];
const DEFAULT_TITLE = "Safe cycle route";

/** Een gebruiker die geen auteur en geen beheerder is. */
const otherUser = {
  id: 99,
  username: "other",
  name: "Other User",
  role: "contributor",
};
const secondAdmin = {
  id: 98,
  username: "admin2",
  name: "Admin Two",
  role: "admin",
};

// ---------------------------------------------------------------------------
// Hulpfuncties
// ---------------------------------------------------------------------------

let harness: ReturnType<typeof routeHarness>;
let routes: {
  create: typeof import("../server/api/issues/index.post").default;
  update: typeof import("../server/api/issues/[id].patch").default;
  remove: typeof import("../server/api/issues/[id].delete").default;
  removeMany: typeof import("../server/api/issues/bulk-delete.post").default;
  get: typeof import("../server/api/issues/[id].get").default;
  checkSlug: typeof import("../server/api/issues/slug.post").default;
  list: typeof import("../server/api/issues/index.get").default;
  search: typeof import("../server/api/issues/search.get").default;
  searchLocations: typeof import("../server/api/issues/search-locations.get").default;
  print: typeof import("../server/api/issues/print.get").default;
  updatedBy: typeof import("../server/api/issues/[id]/updated-by.get").default;
  removedImages: typeof import("../server/api/issues/[id]/removed-images/index.get").default;
  deleteRemovedImage: typeof import("../server/api/issues/[id]/removed-images/[hash].delete").default;
};
let commentRoutes: {
  create: typeof import("../server/api/issues/[id]/comments/index.post").default;
  list: typeof import("../server/api/issues/[id]/comments/index.get").default;
  update: typeof import("../server/api/comments/[id].patch").default;
  remove: typeof import("../server/api/comments/[id].delete").default;
};

const EVENT_NAMES = [
  "issue:created",
  "issue:modified",
  "issue:deleted",
  "issues:deleted",
  "comment:created",
  "comment:modified",
  "comment:deleted",
  "tags:changed",
] as const;
type EventName = (typeof EVENT_NAMES)[number];

/** Alle server-events van deze test, op volgorde. */
let events: { name: EventName; payload: unknown }[] = [];

function lastEvent() {
  return events.at(-1);
}

function eventsNamed(name: EventName) {
  return events.filter((event) => event.name === name);
}

beforeEach(async () => {
  harness = routeHarness();
  db = await migratedDatabase();
  seed(db);
  routes = {
    create: (await import("../server/api/issues/index.post")).default,
    update: (await import("../server/api/issues/[id].patch")).default,
    remove: (await import("../server/api/issues/[id].delete")).default,
    removeMany: (await import("../server/api/issues/bulk-delete.post")).default,
    get: (await import("../server/api/issues/[id].get")).default,
    checkSlug: (await import("../server/api/issues/slug.post")).default,
    list: (await import("../server/api/issues/index.get")).default,
    search: (await import("../server/api/issues/search.get")).default,
    searchLocations: (await import("../server/api/issues/search-locations.get"))
      .default,
    print: (await import("../server/api/issues/print.get")).default,
    updatedBy: (await import("../server/api/issues/[id]/updated-by.get"))
      .default,
    removedImages: (
      await import("../server/api/issues/[id]/removed-images/index.get")
    ).default,
    deleteRemovedImage: (
      await import("../server/api/issues/[id]/removed-images/[hash].delete")
    ).default,
  };
  commentRoutes = {
    create: (await import("../server/api/issues/[id]/comments/index.post"))
      .default,
    list: (await import("../server/api/issues/[id]/comments/index.get"))
      .default,
    update: (await import("../server/api/comments/[id].patch")).default,
    remove: (await import("../server/api/comments/[id].delete")).default,
  };
  events = [];
  for (const name of EVENT_NAMES)
    getEmitter().on(name, (payload: unknown) => events.push({ name, payload }));
});

afterEach(() => {
  getEmitter().removeAllListeners();
  db.close();
  vi.unstubAllGlobals();
});

function setUser(user: Record<string, unknown> | null) {
  harness.event.context.user = user as typeof admin | null;
}

/** Zet het id in de route-URL (`[id]`). */
function setId(id: number | string | undefined) {
  harness.input.params.id = id === undefined ? undefined : String(id);
}

function setBody(body: unknown) {
  harness.input.body = body as Record<string, unknown>;
}

function setQuery(query: Record<string, unknown>) {
  harness.input.query = query;
}

/**
 * Maakt een onderwerp aan met de standaardbeschrijving, -tags en -geometrie,
 * en zet het id in de route-URL voor de volgende aanroep.
 */
async function createIssue(title = DEFAULT_TITLE) {
  setBody({
    title,
    description: DESCRIPTION,
    category_id: 1,
    geometry,
    tags: RAW_TAGS,
  });
  const issue = await routes.create(harness.event);
  setId(issue.id);
  return issue;
}

/** Een volledige, geldige body voor aanmaken of wijzigen. */
function validIssueBody(overrides: Record<string, unknown> = {}) {
  return {
    title: "x",
    description: "x",
    geometry,
    category_id: 1,
    ...overrides,
  };
}

async function updateIssue(body: Record<string, unknown>) {
  setBody(body);
  return routes.update(harness.event);
}

function issueCount() {
  return db.prepare("SELECT COUNT(*) AS count FROM issues").get()!.count;
}

function storedColumn(issueId: number, column: string) {
  return db
    .prepare(`SELECT ${column} AS value FROM issues WHERE id = ?`)
    .get(issueId)!.value;
}

/** Zet de laatste wijziging terug naar 2000, zodat dit onderwerp het oudste is. */
function makeOldest(issueId: number) {
  db.prepare(
    "UPDATE issues SET updated_at = '2000-01-01 00:00:00' WHERE id = ?",
  ).run(issueId);
}

async function search(query: Record<string, unknown> = {}) {
  setQuery(query);
  return routes.search(harness.event);
}

type ListItem = Record<string, unknown> & { id: number };

async function list(query: Record<string, unknown> = {}) {
  setQuery(query);
  return (await routes.list(harness.event)) as ListItem[];
}

/** De afbeeldings-URL zoals ophalen, de lijst en de zoekresultaten die tonen. */
async function imageUrlsShown() {
  const shownByGet = (await routes.get(harness.event)).imageUrl;
  const [listed] = await list();
  const [found] = (await search()).items;
  return {
    get: shownByGet,
    list: listed!.imageUrl,
    search: found!.imageUrl,
  };
}

/** De reactie zoals die in de database staat, of null. */
async function storedComment(id: number) {
  const { getCommentById } = await import("../server/utils/comments");
  return getCommentById(db, id);
}

/** Plaatst een reactie bij een onderwerp en geeft die terug. */
async function addComment(issueId: number, body: string) {
  setId(issueId);
  setBody({ body });
  return commentRoutes.create(harness.event);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("doorsturen van numerieke kaart-URL's", () => {
  async function middleware() {
    return (await import("../server/middleware/redirect-numeric-issue-ids"))
      .default;
  }

  function requestUrl(path: string) {
    vi.stubGlobal("getRequestURL", () => new URL(path, "https://example.test"));
  }

  it.each([
    { query: "", description: "zonder query" },
    { query: "?tag=veilig&search=fiets%20route", description: "met query" },
  ])(
    "stuurt /kaart/<id> door naar de slug, $description",
    async ({ query }) => {
      const issue = await createIssue();
      const response = Promise.resolve();
      const sendRedirect = vi.fn(() => response);
      vi.stubGlobal("sendRedirect", sendRedirect);
      // Voorloopnullen horen bij hetzelfde id.
      requestUrl(`/kaart/00${issue.id}${query}`);

      // Het antwoord teruggeven voorkomt dat Nitro de pagina ook nog rendert.
      expect((await middleware())(harness.event)).toBe(response);
      expect(sendRedirect).toHaveBeenCalledExactlyOnceWith(
        harness.event,
        `/kaart/${issue.slug}${query}`,
        302,
      );
    },
  );

  it.each([
    { path: "/" },
    { path: "/lijst" },
    { path: "/kaart/safe-cycle-route" },
    { path: "/api/issues/1" },
    { path: "/kaart/999" },
    { path: "/kaart/1/extra" },
  ])("laat $path ongemoeid", async ({ path }) => {
    await createIssue();
    const sendRedirect = vi.fn();
    vi.stubGlobal("sendRedirect", sendRedirect);
    requestUrl(path);

    expect((await middleware())(harness.event)).toBeUndefined();
    expect(sendRedirect).not.toHaveBeenCalled();
  });

  it("laat een onderwerp zonder slug ongemoeid", async () => {
    const issue = await createIssue();
    db.prepare("UPDATE issues SET slug = '' WHERE id = ?").run(issue.id!);
    const sendRedirect = vi.fn();
    vi.stubGlobal("sendRedirect", sendRedirect);
    requestUrl(`/kaart/${issue.id}`);

    (await middleware())(harness.event);

    expect(sendRedirect).not.toHaveBeenCalled();
  });
});

describe("onderwerp aanmaken", () => {
  it("verwijdert scripts uit de beschrijving", async () => {
    const issue = await createIssue();

    expect(issue.description).not.toContain("script");
  });

  it("slaat de beschrijving ook op als doorzoekbare platte tekst", async () => {
    const issue = await createIssue();

    expect(storedColumn(issue.id!, "plain_text")).toBe("Safe crossing");
  });

  it("normaliseert en ontdubbelt de tags", async () => {
    const issue = await createIssue();

    expect(issue.tags).toEqual(["cafe", "bike"]);
  });

  it("maakt een slug van de titel", async () => {
    const issue = await createIssue();

    expect(issue.slug).toBe("safe-cycle-route");
  });

  it("legt vast wie het onderwerp het laatst wijzigde en wanneer", async () => {
    const issue = await createIssue();

    expect(storedColumn(issue.id!, "updated_by_user_id")).toBe(admin.id);
    // De datum staat onder de titel.
    expect(issue).toMatchObject({ updated_at: expect.any(String) });
  });

  it("meldt het nieuwe onderwerp met maker en tags", async () => {
    const issue = await createIssue();

    expect(lastEvent()).toEqual({
      name: "issue:created",
      payload: expect.objectContaining({
        id: issue.id,
        createdBy: admin.name,
        tags: ["cafe", "bike"],
      }),
    });
  });

  it("stuurt de omschrijving, met alle foto's, niet mee in de melding", async () => {
    const issue = await createIssue();

    expect(issue).toHaveProperty("description");
    expect(lastEvent()!.payload).not.toHaveProperty("description");
  });

  it("meldt dat er nieuwe tags zijn", async () => {
    await createIssue();

    expect(eventsNamed("tags:changed")).toHaveLength(1);
  });

  it("maakt zonder tags een onderwerp zonder tagkoppelingen", async () => {
    setBody(validIssueBody({ title: "Zonder tags" }));

    const issue = await routes.create(harness.event);

    expect(issue.tags).toEqual([]);
    expect(
      db.prepare("SELECT * FROM issue_tags WHERE issue_id = ?").all(issue.id!),
    ).toEqual([]);
  });

  it("geeft een onderwerp zonder afbeelding geen afbeeldings-URL", async () => {
    setBody(validIssueBody({ description: "<p>Beschrijving</p>" }));

    expect((await routes.create(harness.event)).imageUrl).toBeNull();
  });

  // Elk verplicht veld (titel, beschrijving, geometrie) ontbreekt een keer.
  it.each([
    { missing: "alles", body: {} },
    { missing: "de geometrie", body: { title: "x", description: "x" } },
    { missing: "de beschrijving", body: { title: "x", geometry } },
    { missing: "de titel", body: { description: "x", geometry } },
  ])("weigert een onderwerp zonder $missing met 400", async ({ body }) => {
    setBody(body);

    await expect(routes.create(harness.event)).rejects.toMatchObject({
      statusCode: 400,
    });
    expect(events).toEqual([]);
  });
});

describe("nieuwe tags zonder rechten op tags", () => {
  beforeEach(() => {
    db.exec(
      "UPDATE admin_sections SET open_to_users = 0 WHERE section = 'tags'",
    );
    db.exec("INSERT INTO tags (tag, label) VALUES ('bike', 'Bike')");
    setUser(member);
  });

  it("weigert een nieuw onderwerp met een nieuwe tag met 403", async () => {
    setBody(validIssueBody({ tags: ["nieuw"] }));

    await expect(routes.create(harness.event)).rejects.toMatchObject({
      statusCode: 403,
    });
    expect(issueCount()).toBe(0);
  });

  it("weigert een wijziging met een nieuwe tag met 403", async () => {
    setUser(admin);
    await createIssue();
    setUser(member);

    await expect(updateIssue({ tags: ["nieuw"] })).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("laat een bestaande tag wel toe", async () => {
    setBody(validIssueBody({ tags: ["bike"] }));

    expect((await routes.create(harness.event)).tags).toEqual(["bike"]);
  });

  it("laat een admin wel nieuwe tags aanmaken", async () => {
    setUser(admin);
    setBody(validIssueBody({ tags: ["nieuw"] }));

    expect((await routes.create(harness.event)).tags).toEqual(["nieuw"]);
  });
});

describe("onderwerp ophalen", () => {
  it("geeft geometrie, gesorteerde tags en afbeeldings-URL terug", async () => {
    const issue = await createIssue();

    expect(await routes.get(harness.event)).toMatchObject({
      updated_at: expect.any(String),
      geometry,
      tags: ["bike", "cafe"],
      imageUrl: imageUrl(issue.id!),
    });
  });

  it("vindt een onderwerp op een numeriek id met voorloopnullen", async () => {
    const issue = await createIssue();
    setId(`00${issue.id}`);

    expect(await routes.get(harness.event)).toMatchObject({
      id: issue.id,
      slug: issue.slug,
    });
  });

  it("vindt een onderwerp op zijn slug", async () => {
    const issue = await createIssue();
    setId(issue.slug!);

    expect(await routes.get(harness.event)).toMatchObject({ id: issue.id });
  });

  it("toont voor een oud onderwerp zonder wijzigingsdatum de aanmaakdatum", async () => {
    const issue = await createIssue();
    db.prepare("UPDATE issues SET updated_at = NULL WHERE id = ?").run(
      issue.id!,
    );

    const legacy = await routes.get(harness.event);

    expect(legacy.updated_at).toBe(legacy.created_at);
  });
});

describe("onderwerp wijzigen", () => {
  const lineGeometry = {
    type: "LineString",
    coordinates: [
      [6, 52],
      [7, 53],
    ],
  };

  /** Wijzigt alle velden als de gewone gebruiker. */
  async function updateEverythingAsMember() {
    await createIssue();
    setUser({ ...admin, id: member.id, name: member.name });
    return updateIssue({
      title: "Updated",
      description: "<p>New text</p>",
      geometry: lineGeometry,
      category_id: 2,
      tags: ["new"],
    });
  }

  it("slaat alle velden op", async () => {
    expect(await updateEverythingAsMember()).toMatchObject({
      title: "Updated",
      category_id: 2,
      tags: ["new"],
    });
  });

  it("werkt de platte tekst en de afbeelding bij", async () => {
    const updated = await updateEverythingAsMember();

    expect(storedColumn(updated.id!, "plain_text")).toBe("New text");
    expect((await routes.get(harness.event)).imageUrl).toBeNull();
  });

  it("legt vast wie het onderwerp wijzigde", async () => {
    const updated = await updateEverythingAsMember();

    expect(storedColumn(updated.id!, "updated_by_user_id")).toBe(member.id);
    expect(await routes.updatedBy(harness.event)).toMatchObject({
      updated_by_name: member.name,
      updated_at: expect.any(String),
    });
  });

  it("meldt de wijziging met de opgeslagen gegevens", async () => {
    await updateEverythingAsMember();

    expect(lastEvent()).toEqual({
      name: "issue:modified",
      payload: expect.objectContaining({
        modifiedByUserId: member.id,
        title: "Updated",
      }),
    });
  });

  it("stuurt de omschrijving, met alle foto's, niet mee in de melding", async () => {
    const updated = await updateEverythingAsMember();

    expect(updated).toHaveProperty("description");
    expect(lastEvent()!.payload).not.toHaveProperty("description");
  });

  it("weigert een wijziging op basis van een verouderde versie", async () => {
    const issue = await createIssue();

    await expect(
      updateIssue({ title: "Te laat", updated_at: "2000-01-01 00:00:00" }),
    ).rejects.toMatchObject({ statusCode: 409 });

    expect(storedColumn(issue.id!, "title")).toBe(issue.title);
  });

  it("slaat een wijziging op basis van de laatste versie op", async () => {
    const { updated_at } = await createIssue();

    expect(await updateIssue({ title: "Op tijd", updated_at })).toMatchObject({
      title: "Op tijd",
    });
  });

  it("wijzigt alleen de tags", async () => {
    await createIssue();

    expect((await updateIssue({ tags: ["only"] })).tags).toEqual(["only"]);
  });

  it("behoudt de tags als alleen de titel verandert", async () => {
    await createIssue();
    await updateIssue({ tags: ["only"] });

    expect((await updateIssue({ title: "Rename" })).tags).toEqual(["only"]);
  });

  it("meldt nieuwe tags, maar niet tags die al bestaan", async () => {
    await createIssue();
    await updateIssue({ tags: ["only"] });
    // "bike" bestaat al; andere clients kennen die tag dus.
    await updateIssue({ tags: ["only", "bike"] });

    // Eén keer bij het aanmaken, één keer voor "only".
    expect(eventsNamed("tags:changed")).toHaveLength(2);
  });

  it("weigert een wijziging zonder velden met 400", async () => {
    await createIssue();

    await expect(updateIssue({})).rejects.toMatchObject({ statusCode: 400 });
  });

  it("toont wie het laatst wijzigde alleen aan ingelogde gebruikers", async () => {
    await createIssue();
    setUser(null);

    await expect(routes.updatedBy(harness.event)).rejects.toMatchObject({
      statusCode: 401,
    });
  });

  it("toont de laatste wijziger niet in de zoekresultaten", async () => {
    await createIssue();

    expect((await search()).items[0]).not.toHaveProperty("updated_by_name");
  });
});

describe("naam in meldingen zonder weergavenaam", () => {
  // Zonder naam valt de melding terug op de gebruikersnaam, en daarna op "Onbekend".
  it.each([
    { username: "admin@example.test", expectedName: "admin@example.test" },
    { username: "", expectedName: "Onbekend" },
  ])(
    "noemt $expectedName als maker van een nieuw onderwerp",
    async ({ username, expectedName }) => {
      setUser({ ...admin, name: "", username });

      const created = await createIssue();

      expect(lastEvent()!.payload).toMatchObject({
        id: created.id,
        createdBy: expectedName,
        createdByUserId: admin.id,
      });
    },
  );

  it.each([
    { username: "admin@example.test", expectedName: "admin@example.test" },
    { username: "", expectedName: "Onbekend" },
  ])(
    "noemt $expectedName als wijziger van een onderwerp",
    async ({ username, expectedName }) => {
      setUser({ ...admin, name: "", username });
      const created = await createIssue();

      await updateIssue({ title: "Gewijzigde titel" });

      expect(lastEvent()!.payload).toMatchObject({
        id: created.id,
        modifiedBy: expectedName,
        modifiedByUserId: admin.id,
      });
    },
  );
});

describe("aanmaken en wijzigen: ongeldige invoer", () => {
  const actions = [
    { action: "create" as const },
    { action: "update" as const },
  ];

  it.each(actions)(
    "weigert bij $action een slug die geen tekst is, zonder iets te wijzigen",
    async ({ action }) => {
      await createIssue();
      events = [];
      setBody(validIssueBody({ title: "Niet opslaan", slug: 123 }));

      await expect(routes[action](harness.event)).rejects.toMatchObject({
        statusCode: 400,
      });

      expect(issueCount()).toBe(1);
      expect((await routes.get(harness.event)).title).toBe(DEFAULT_TITLE);
      expect(events).toEqual([]);
    },
  );

  it.each([
    { action: "create" as const, field: "tags", invalid: { tags: "wrong" } },
    { action: "update" as const, field: "tags", invalid: { tags: "wrong" } },
    {
      action: "create" as const,
      field: "geometrie",
      invalid: { geometry: { type: "NotGeometry" } },
    },
    {
      action: "update" as const,
      field: "geometrie",
      invalid: { geometry: { type: "NotGeometry" } },
    },
  ])(
    "weigert bij $action ongeldige $field met 400",
    async ({ action, invalid }) => {
      await createIssue();
      setBody(validIssueBody(invalid));

      await expect(routes[action](harness.event)).rejects.toMatchObject({
        statusCode: 400,
      });
    },
  );

  it.each(actions)(
    "draait $action helemaal terug als het opslaan van tags mislukt, zonder melding",
    async ({ action }) => {
      await createIssue();
      db.exec(
        "CREATE TRIGGER fail_tag BEFORE INSERT ON issue_tags BEGIN SELECT RAISE(ABORT, 'tag failure'); END",
      );
      events = [];
      setBody(validIssueBody({ title: "Must roll back", tags: ["new"] }));

      await expect(routes[action](harness.event)).rejects.toThrow(
        "tag failure",
      );

      expect(db.prepare("SELECT title FROM issues").all()).toEqual([
        { title: DEFAULT_TITLE },
      ]);
      expect((await routes.get(harness.event)).tags).toEqual(["bike", "cafe"]);
      expect(events).toEqual([]);
    },
  );

  it.each([
    { action: "create" as const },
    { action: "update" as const },
    { action: "remove" as const },
  ])(
    "weigert $action door een bezoeker met 401, zonder iets te wijzigen",
    async ({ action }) => {
      await createIssue();
      setUser(null);
      events = [];

      await expect(routes[action](harness.event)).rejects.toMatchObject({
        statusCode: 401,
      });

      expect(issueCount()).toBe(1);
      expect(events).toEqual([]);
    },
  );

  it.each([
    { action: "get" as const },
    { action: "update" as const },
    { action: "remove" as const },
  ])("weigert $action zonder id met 400", async ({ action }) => {
    setBody({ title: "x" });

    await expect(routes[action](harness.event)).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it.each([
    { action: "get" as const },
    { action: "update" as const },
    { action: "remove" as const },
  ])("geeft 404 op $action voor een onbekend onderwerp", async ({ action }) => {
    setBody({ title: "x" });
    setId(999);

    await expect(routes[action](harness.event)).rejects.toMatchObject({
      statusCode: 404,
    });
  });
});

describe("slugs", () => {
  it("geeft een tweede onderwerp met dezelfde titel een volgnummer", async () => {
    await createIssue("De Brink op slot");

    expect((await createIssue("De Brink op slot")).slug).toBe(
      "de-brink-op-slot-2",
    );
  });

  it("normaliseert een eigen slug bij het aanmaken", async () => {
    setBody(validIssueBody({ slug: " Eigen slug " }));

    expect((await routes.create(harness.event)).slug).toBe("eigen-slug");
  });

  it("zet een lege slug terug naar de slug van de titel", async () => {
    setBody(validIssueBody({ title: "Titel als slug", slug: "Eigen slug" }));
    const created = await routes.create(harness.event);
    setId(created.id);

    expect((await updateIssue({ slug: "   " })).slug).toBe("titel-als-slug");
    expect((await routes.get(harness.event)).slug).toBe("titel-als-slug");
  });

  it("geeft een gewijzigde slug die al bestaat een volgnummer", async () => {
    const first = await createIssue("Eerste");
    const second = await createIssue("Tweede");
    setId(first.id);
    await updateIssue({ slug: "Aangepaste slug" });

    setId(second.id);

    expect((await updateIssue({ slug: "Aangepaste slug" })).slug).toBe(
      "aangepaste-slug-2",
    );
  });

  it("vindt een onderwerp na een slugwijziging nog steeds op zijn id", async () => {
    const issue = await createIssue();
    await updateIssue({ slug: "Aangepaste slug" });

    setId(issue.id);

    expect(await routes.get(harness.event)).toMatchObject({
      id: issue.id,
      slug: "aangepaste-slug",
    });
  });

  describe("voorvertoning van een slug", () => {
    beforeEach(async () => {
      // Onderwerp 1 en 2 delen een titel; 3 heeft een andere.
      await createIssue("De Brink op slot");
      await createIssue("De Brink op slot");
      await createIssue("Ander onderwerp");
    });

    // Het onderwerp dat wordt bewerkt, telt niet mee als bezette slug.
    it.each([
      {
        slug: "De Brink op slot",
        editing: "een nieuw onderwerp",
        issueId: undefined,
        expected: "de-brink-op-slot-3",
      },
      {
        slug: "De Brink op slot",
        editing: "onderwerp 1",
        issueId: 1,
        expected: "de-brink-op-slot",
      },
      {
        slug: "de-brink-op-slot-2",
        editing: "onderwerp 3",
        issueId: 3,
        expected: "de-brink-op-slot-3",
      },
      {
        slug: "de-brink-op-slot-2",
        editing: "onderwerp 2",
        issueId: 2,
        expected: "de-brink-op-slot-2",
      },
    ])(
      "maakt van '$slug' voor $editing de slug $expected",
      async ({ slug, issueId, expected }) => {
        setBody({ slug, issueId });

        expect(await routes.checkSlug(harness.event)).toEqual({
          slug: expected,
        });
      },
    );

    it.each([
      { invalid: "een slug die geen tekst is", body: { slug: 123 } },
      {
        invalid: "een issue-id als tekst",
        body: { slug: "valid", issueId: "1" },
      },
    ])("weigert $invalid met 400", async ({ body }) => {
      setBody(body);

      await expect(routes.checkSlug(harness.event)).rejects.toMatchObject({
        statusCode: 400,
      });
    });
  });
});

describe("opgeslagen foto's", () => {
  const PHOTO = `<img src="${IMAGE_DATA_URL}" />`;
  const STORED_PHOTO = `<img src="${imageAddress()}" />`;
  const NO_PHOTO = "<p>Zonder foto</p>";

  /** De inhoud van alle foto's in de database, als tekst. */
  function storedPhotos() {
    return db
      .prepare("SELECT data FROM images")
      .all()
      .map(({ data }) => Buffer.from(data as Uint8Array).toString());
  }

  /** De onderwerpen waarin een foto staat of heeft gestaan. */
  function linkedIssueIds() {
    return db
      .prepare("SELECT issue_id FROM issue_images ORDER BY issue_id")
      .all()
      .map(({ issue_id }) => issue_id);
  }

  async function createIssueWith(description: string) {
    setBody(validIssueBody({ description }));
    const issue = await routes.create(harness.event);
    setId(issue.id);
    return issue;
  }

  it("bewaart de foto apart en zet het adres in de tekst", async () => {
    const issue = await createIssueWith(PHOTO);

    expect(issue.description).toBe(STORED_PHOTO);
    expect(storedPhotos()).toEqual(["hello"]);
  });

  it("bewaart een nieuwe foto ook bij het wijzigen", async () => {
    await createIssueWith(NO_PHOTO);

    const updated = await updateIssue({ description: PHOTO });

    expect(updated.description).toBe(STORED_PHOTO);
    expect(storedPhotos()).toEqual(["hello"]);
  });

  it("laat een adres ongewijzigd bij opnieuw opslaan", async () => {
    await createIssueWith(PHOTO);

    const updated = await updateIssue({ description: STORED_PHOTO });

    expect(updated.description).toBe(STORED_PHOTO);
  });

  it("bewaart dezelfde foto in twee onderwerpen één keer", async () => {
    const first = await createIssueWith(PHOTO);
    const second = await createIssueWith(PHOTO);

    expect(storedPhotos()).toEqual(["hello"]);
    expect(linkedIssueIds()).toEqual([first.id, second.id]);
  });

  it("onthoudt in welk onderwerp een weggehaalde foto stond", async () => {
    const issue = await createIssueWith(PHOTO);

    await updateIssue({ description: NO_PHOTO });

    expect(linkedIssueIds()).toEqual([issue.id]);
  });

  // Een browser plakt een gekopieerde foto met het volledige adres.
  it("maakt het volledige adres van een eigen foto weer kort", async () => {
    await createIssueWith(PHOTO);

    const copy = await createIssueWith(
      `<img src="https://kaart.example.test${imageAddress()}">`,
    );

    expect(copy.description).toBe(STORED_PHOTO);
  });

  it("laat het adres van een foto van een andere site staan", async () => {
    const html = `<img src="https://andere.example.test${imageAddress()}" />`;

    expect((await createIssueWith(html)).description).toBe(html);
  });

  it("bewaart geen foto als het opslaan mislukt", async () => {
    // Een onbekende categorie wordt pas door de database geweigerd.
    setBody(validIssueBody({ description: PHOTO, category_id: 999 }));

    await expect(routes.create(harness.event)).rejects.toThrow();
    expect(storedPhotos()).toEqual([]);
  });

  it("bewaart de foto van een nieuwe opmerking apart", async () => {
    const issue = await createIssueWith(NO_PHOTO);

    const comment = await addComment(issue.id!, PHOTO);

    expect(comment.body).toBe(STORED_PHOTO);
    expect(storedPhotos()).toEqual(["hello"]);
  });

  it("bewaart een nieuwe foto ook bij het wijzigen van een opmerking", async () => {
    const issue = await createIssueWith(NO_PHOTO);
    const comment = await addComment(issue.id!, NO_PHOTO);
    setId(comment.id);
    setBody({ body: PHOTO });

    const updated = await commentRoutes.update(harness.event);

    expect(updated.body).toBe(STORED_PHOTO);
    expect(storedPhotos()).toEqual(["hello"]);
  });

  describe("verwijderde foto's van een onderwerp", () => {
    /** Slaat een onderwerp op met de foto en daarna zonder. */
    async function createIssueWithRemovedPhoto() {
      const issue = await createIssueWith(PHOTO);
      await updateIssue({ description: NO_PHOTO });
      return issue;
    }

    function removedPhotos() {
      return routes.removedImages(harness.event);
    }

    /** Verwijdert de foto "hello" definitief bij het onderwerp in de route-URL. */
    function deletePhoto() {
      harness.input.params.hash = imageVersion(IMAGE_DATA_URL);
      return routes.deleteRemovedImage(harness.event);
    }

    it("toont een foto die uit de tekst is gehaald", async () => {
      await createIssueWithRemovedPhoto();

      expect(await removedPhotos()).toEqual([imageVersion(IMAGE_DATA_URL)]);
    });

    it("toont alleen wat niet meer in de tekst staat", async () => {
      await createIssueWith(`${PHOTO}<img src="${OTHER_IMAGE_DATA_URL}">`);

      await updateIssue({ description: STORED_PHOTO });

      expect(await removedPhotos()).toEqual([
        imageVersion(OTHER_IMAGE_DATA_URL),
      ]);
    });

    it("toont een teruggezette foto niet meer", async () => {
      await createIssueWithRemovedPhoto();

      await updateIssue({ description: STORED_PHOTO });

      expect(await removedPhotos()).toEqual([]);
    });

    it("toont geen foto's van een ander onderwerp", async () => {
      await createIssueWithRemovedPhoto();
      await createIssueWith(NO_PHOTO);

      expect(await removedPhotos()).toEqual([]);
    });

    it("verwijdert een foto definitief", async () => {
      await createIssueWithRemovedPhoto();

      await deletePhoto();

      expect(await removedPhotos()).toEqual([]);
      expect(storedPhotos()).toEqual([]);
    });

    it("bewaart de foto als die nog in een ander onderwerp staat", async () => {
      const other = await createIssueWith(PHOTO);
      await createIssueWithRemovedPhoto();

      await deletePhoto();

      expect(await removedPhotos()).toEqual([]);
      expect(storedPhotos()).toEqual(["hello"]);
      expect(linkedIssueIds()).toEqual([other.id]);
    });

    it("bewaart de foto als die ook bij een ander onderwerp is weggehaald", async () => {
      const other = await createIssueWithRemovedPhoto();
      await createIssueWithRemovedPhoto();

      await deletePhoto();

      setId(other.id);
      expect(await removedPhotos()).toEqual([imageVersion(IMAGE_DATA_URL)]);
      expect(storedPhotos()).toEqual(["hello"]);
    });

    it("bewaart de foto als die nog in een opmerking staat", async () => {
      const issue = await createIssueWithRemovedPhoto();
      await addComment(issue.id!, PHOTO);

      await deletePhoto();

      expect(await removedPhotos()).toEqual([]);
      expect(storedPhotos()).toEqual(["hello"]);
    });

    it("weigert een foto te verwijderen die nog in de tekst staat", async () => {
      const issue = await createIssueWith(PHOTO);

      await expect(deletePhoto()).rejects.toMatchObject({ statusCode: 404 });

      expect(storedPhotos()).toEqual(["hello"]);
      expect(linkedIssueIds()).toEqual([issue.id]);
    });

    it("weigert het tonen door een bezoeker met 401", async () => {
      await createIssueWithRemovedPhoto();
      setUser(null);

      await expect(removedPhotos()).rejects.toMatchObject({ statusCode: 401 });
    });

    it("weigert het verwijderen door een bezoeker met 401", async () => {
      await createIssueWithRemovedPhoto();
      setUser(null);

      await expect(deletePhoto()).rejects.toMatchObject({ statusCode: 401 });
      expect(storedPhotos()).toEqual(["hello"]);
    });
  });

  describe("opruimen", () => {
    const FIRST_DAY = new Date("2026-01-01T12:00:00Z");
    /** 89 en 91 dagen na de eerste dag: net binnen en net na de 90 dagen. */
    const DAY_89 = new Date("2026-03-31T12:00:00Z");
    const DAY_91 = new Date("2026-04-02T12:00:00Z");

    it("bewaart een foto die nog in een onderwerp staat", async () => {
      await createIssueWith(PHOTO);

      cleanUpImages(db, FIRST_DAY);
      cleanUpImages(db, DAY_91);

      expect(storedPhotos()).toEqual(["hello"]);
    });

    it("bewaart een weggehaalde foto 90 dagen", async () => {
      await createIssueWith(PHOTO);
      await updateIssue({ description: NO_PHOTO });

      cleanUpImages(db, FIRST_DAY);
      cleanUpImages(db, DAY_89);

      expect(storedPhotos()).toEqual(["hello"]);
    });

    it("verwijdert een weggehaalde foto na 90 dagen", async () => {
      await createIssueWith(PHOTO);
      await updateIssue({ description: NO_PHOTO });

      cleanUpImages(db, FIRST_DAY);
      cleanUpImages(db, DAY_91);

      expect(storedPhotos()).toEqual([]);
      expect(linkedIssueIds()).toEqual([]);
    });

    it("begint opnieuw te tellen als de foto tussendoor weer is gebruikt", async () => {
      await createIssueWith(PHOTO);
      await updateIssue({ description: NO_PHOTO });
      cleanUpImages(db, FIRST_DAY);
      await updateIssue({ description: STORED_PHOTO });
      cleanUpImages(db, DAY_89);
      await updateIssue({ description: NO_PHOTO });

      cleanUpImages(db, DAY_91);

      expect(storedPhotos()).toEqual(["hello"]);
    });

    it("bewaart de foto van een verwijderd onderwerp ook 90 dagen", async () => {
      await createIssueWith(PHOTO);
      await routes.remove(harness.event);

      cleanUpImages(db, FIRST_DAY);
      cleanUpImages(db, DAY_89);
      expect(storedPhotos()).toEqual(["hello"]);

      cleanUpImages(db, DAY_91);
      expect(storedPhotos()).toEqual([]);
    });

    it("telt een opmerking als gebruik", async () => {
      const issue = await createIssueWith(NO_PHOTO);
      await addComment(issue.id!, PHOTO);

      cleanUpImages(db, FIRST_DAY);
      cleanUpImages(db, DAY_91);

      expect(storedPhotos()).toEqual(["hello"]);
    });

    it("telt een verwijderde opmerking niet als gebruik", async () => {
      const issue = await createIssueWith(NO_PHOTO);
      const comment = await addComment(issue.id!, PHOTO);
      setId(comment.id);
      await commentRoutes.remove(harness.event);

      cleanUpImages(db, FIRST_DAY);
      cleanUpImages(db, DAY_91);

      expect(storedPhotos()).toEqual([]);
    });

    it("telt een sitetekst als gebruik", async () => {
      await createIssueWith(PHOTO);
      await updateIssue({ description: NO_PHOTO });
      db.prepare("UPDATE text SET text = ? WHERE key = 'intro.content'").run(
        STORED_PHOTO,
      );

      cleanUpImages(db, FIRST_DAY);
      cleanUpImages(db, DAY_91);

      expect(storedPhotos()).toEqual(["hello"]);
    });
  });
});

describe("afbeeldingsversie", () => {
  it("staat in de URL van een nieuw onderwerp en in de melding", async () => {
    const created = await createIssue();

    expect(created.imageUrl).toBe(imageUrl(created.id!));
    expect(lastEvent()!.payload).toMatchObject({
      imageUrl: imageUrl(created.id!),
    });
  });

  it("blijft gelijk als alleen de tekst rond de afbeelding verandert", async () => {
    const created = await createIssue();

    expect(
      await updateIssue({
        description: `<p>Andere tekst</p><img src="${IMAGE_DATA_URL}">`,
      }),
    ).toMatchObject({
      imageUrl: imageUrl(created.id!),
      updated_at: expect.any(String),
    });
    expect(lastEvent()!.payload).toMatchObject({
      updated_at: expect.any(String),
    });
  });

  it("verandert overal als de afbeelding verandert", async () => {
    const created = await createIssue();
    const newUrl = imageUrl(created.id!, OTHER_IMAGE_DATA_URL);

    const updated = await updateIssue({
      description: `<p>Andere afbeelding</p><img src="${OTHER_IMAGE_DATA_URL}">`,
    });

    expect(newUrl).not.toBe(imageUrl(created.id!));
    expect(updated.imageUrl).toBe(newUrl);
    expect(lastEvent()!.payload).toMatchObject({ imageUrl: newUrl });
    expect(await imageUrlsShown()).toEqual({
      get: newUrl,
      list: newUrl,
      search: newUrl,
    });
  });

  it("verdwijnt overal als de afbeelding wordt verwijderd", async () => {
    await createIssue();

    const updated = await updateIssue({
      description: "<p>Afbeelding verwijderd</p>",
    });

    expect(updated.imageUrl).toBeNull();
    expect(lastEvent()!.payload).toMatchObject({ imageUrl: null });
    expect(await imageUrlsShown()).toEqual({
      get: null,
      list: null,
      search: null,
    });
  });

  describe("in lijsten", () => {
    // Lijsten lezen de opgeslagen versie en lezen of tonen geen beschrijving.
    const STORED_VERSION = "opgeslagen";

    beforeEach(async () => {
      const created = await createIssue();
      db.prepare("UPDATE issues SET image_version = ? WHERE id = ?").run(
        STORED_VERSION,
        created.id!,
      );
    });

    it.each([{ fields: "imageUrl" }, { fields: "id,imageUrl" }])(
      "gebruikt de opgeslagen versie in de lijst met velden $fields",
      async ({ fields }) => {
        expect(await list({ fields })).toEqual([
          { id: 1, imageUrl: `/api/issues/1/image?v=${STORED_VERSION}` },
        ]);
      },
    );

    it("gebruikt de opgeslagen versie in de zoekresultaten, zonder beschrijving of versieveld", async () => {
      const [item] = (await search()).items;

      expect(item).toMatchObject({
        imageUrl: `/api/issues/1/image?v=${STORED_VERSION}`,
      });
      expect(item).not.toHaveProperty("description");
      expect(item).not.toHaveProperty("image_version");
    });
  });
});

describe("onderwerp verwijderen", () => {
  it("geeft het verwijderde id terug en vindt het onderwerp daarna niet meer", async () => {
    const issue = await createIssue();

    expect(await routes.remove(harness.event)).toEqual({
      id: String(issue.id),
    });

    await expect(routes.get(harness.event)).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it("verwijdert de tagkoppelingen", async () => {
    await createIssue();

    await routes.remove(harness.event);

    expect(db.prepare("SELECT * FROM issue_tags").all()).toEqual([]);
  });

  it("meldt welk onderwerp door wie is verwijderd", async () => {
    const issue = await createIssue();

    await routes.remove(harness.event);

    expect(lastEvent()).toEqual({
      name: "issue:deleted",
      payload: expect.objectContaining({ id: issue.id, deletedBy: admin.name }),
    });
  });
});

describe("meerdere onderwerpen tegelijk verwijderen", () => {
  async function removeMany(body: unknown) {
    setBody(body);
    return routes.removeMany(harness.event);
  }

  function remainingIds() {
    return db
      .prepare("SELECT id FROM issues")
      .all()
      .map((row) => row.id);
  }

  it("verwijdert de gevraagde onderwerpen en slaat dubbele en onbekende id's over", async () => {
    const first = await createIssue("First");
    const second = await createIssue("Second");
    const third = await createIssue("Third");

    expect(
      await removeMany({ ids: [first.id, third.id, first.id, 999] }),
    ).toEqual({ ids: [first.id, third.id] });

    expect(remainingIds()).toEqual([second.id]);
  });

  it("stuurt één melding voor alle verwijderde onderwerpen", async () => {
    const first = await createIssue("First");
    const second = await createIssue("Second");
    events = [];

    await removeMany({ ids: [first.id, second.id] });

    expect(events).toEqual([
      {
        name: "issues:deleted",
        payload: {
          ids: [first.id, second.id],
          deletedBy: admin.name,
          deletedByUserId: admin.id,
        },
      },
    ]);
  });

  it("stuurt geen melding als er niets te verwijderen was", async () => {
    events = [];

    expect(await removeMany({ ids: [999] })).toEqual({ ids: [] });

    expect(events).toEqual([]);
  });

  // Alleen een niet-lege lijst met positieve gehele getallen is geldig.
  it.each([
    { invalid: "zonder ids", body: {} },
    { invalid: "met een lege lijst", body: { ids: [] } },
    { invalid: "met een id als tekst", body: { ids: ["1"] } },
    { invalid: "met id 0", body: { ids: [0] } },
    { invalid: "zonder body", body: null },
  ])("weigert een verzoek $invalid met 400", async ({ body }) => {
    await expect(removeMany(body)).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("lijst van onderwerpen", () => {
  it("geeft slug, geometrie en tags van elk onderwerp", async () => {
    await createIssue();

    expect(await list()).toEqual([
      expect.objectContaining({
        slug: "safe-cycle-route",
        geometry,
        tags: ["bike", "cafe"],
      }),
    ]);
  });

  // De beschrijving kan afbeeldingen als base64 bevatten en is dus groot.
  it("geeft de beschrijving alleen als die gevraagd wordt", async () => {
    await createIssue();

    expect((await list())[0]).not.toHaveProperty("description");
    const { description } = db
      .prepare("SELECT description FROM issues WHERE id = 1")
      .get()!;
    expect(await list({ fields: "id,description" })).toEqual([
      { id: 1, description },
    ]);
  });

  it("geeft alleen de gevraagde velden", async () => {
    await createIssue();

    expect(await list({ fields: "id,title" })).toEqual([
      { id: 1, title: DEFAULT_TITLE },
    ]);
  });

  it("geeft altijd het id mee, ook bij afgeleide velden", async () => {
    await createIssue();

    expect(await list({ fields: "imageUrl,tags" })).toEqual([
      { id: 1, imageUrl: imageUrl(1), tags: ["bike", "cafe"] },
    ]);
  });

  it("filtert op een tag, genormaliseerd", async () => {
    await createIssue();

    expect(await list({ fields: "id", tag: "Café" })).toEqual([{ id: 1 }]);
    expect(await list({ tag: "absent" })).toEqual([]);
  });

  it("weigert onbekende velden met 400", async () => {
    await expect(list({ fields: "password_hash,SQL" })).rejects.toMatchObject({
      statusCode: 400,
    });
  });
});

describe("zoeken", () => {
  /** De titels van de gevonden onderwerpen. */
  async function foundTitles(query: Record<string, string>) {
    return (await search(query)).items.map((item) => item.title);
  }

  it("geeft zonder zoekterm alle onderwerpen", async () => {
    await createIssue();
    await createIssue("Parking");

    expect((await search()).total).toBe(2);
  });

  it("pagineert, met het nieuwste onderwerp eerst en tekstfragmenten", async () => {
    await createIssue();
    await createIssue("Parking");

    const result = await search({
      search: '"safe crossing"',
      itemsPerPage: "1",
      page: "1",
    });

    expect(result.total).toBe(2);
    // Gelijke tijdstempels: het hoogste id komt eerst.
    expect(result.items).toEqual([
      expect.objectContaining({
        id: 2,
        slug: "parking",
        tags: ["bike", "cafe"],
        snippets: expect.any(Array),
        imageUrl: imageUrl(2),
      }),
    ]);
  });

  it.each([
    { field: "de categorienaam", term: "routes" },
    { field: "de tags", term: "cafe" },
  ])("zoekt ook in $field", async ({ term }) => {
    await createIssue();
    await createIssue("Parking");

    expect((await search({ search: term })).total).toBe(2);
  });

  it("behandelt % als gewoon teken, niet als jokerteken", async () => {
    await createIssue();

    expect((await search({ search: "%" })).total).toBe(0);
  });

  describe("filters", () => {
    // "Safe cycle route": categorie 1, tags bike en cafe.
    // "Parking": categorie 2, alleen tag cafe.
    beforeEach(async () => {
      await createIssue();
      const parking = await createIssue("Parking");
      db.prepare("UPDATE issues SET category_id = 2 WHERE id = ?").run(
        parking.id!,
      );
      db.prepare(
        "DELETE FROM issue_tags WHERE issue_id = ? AND tag_id = (SELECT id FROM tags WHERE tag = 'bike')",
      ).run(parking.id!);
    });

    // Meerdere categorieën: een van de categorieën. Meerdere tags (+): alle tags.
    it.each([
      { query: { cat: "2" }, titles: ["Parking"] },
      { query: { cat: "1,2" }, titles: ["Parking", "Safe cycle route"] },
      { query: { tag: "bike" }, titles: ["Safe cycle route"] },
      { query: { tag: "bike+cafe" }, titles: ["Safe cycle route"] },
      { query: { tag: "cafe", cat: "2" }, titles: ["Parking"] },
      { query: { tag: "bike", cat: "2" }, titles: [] },
      { query: { tag: "cafe", search: "parking" }, titles: ["Parking"] },
    ])("vindt met $query: $titles", async ({ query, titles }) => {
      expect((await foundTitles(query)).sort()).toEqual(titles);
    });

    it("telt alleen de gefilterde onderwerpen in het totaal", async () => {
      expect((await search({ tag: "bike" })).total).toBe(1);
    });
  });

  describe("alleen id's", () => {
    beforeEach(async () => {
      await createIssue();
      const parking = await createIssue("Parking");
      await createIssue("Bridge");
      makeOldest(parking.id!);
    });

    it("geeft alle gevonden id's, het laatst gewijzigde eerst, zonder paginering", async () => {
      expect(await search({ idsOnly: "1", itemsPerPage: "1" })).toEqual({
        ids: [3, 1, 2],
      });
    });

    it("houdt rekening met de zoekterm", async () => {
      expect(await search({ idsOnly: "1", search: "parking" })).toEqual({
        ids: [2],
      });
    });
  });

  it.each([
    { invalid: "pagina 0", query: { page: "0" } },
    { invalid: "een pagina boven 10000", query: { page: "10001" } },
    {
      invalid: "een pagina buiten de veilige getallen",
      query: { page: "9007199254740993" },
    },
    { invalid: "een gebroken paginanummer", query: { page: "1.5" } },
    { invalid: "meer dan 100 per pagina", query: { itemsPerPage: "101" } },
    {
      invalid: "een zoekterm van meer dan 200 tekens",
      query: { search: "x".repeat(201) },
    },
    { invalid: "meerdere zoektermen", query: { search: ["x"] } },
    { invalid: "een categorie die geen getal is", query: { cat: "1,x" } },
    { invalid: "meerdere tagparameters", query: { tag: ["bike"] } },
  ])("weigert $invalid met 400", async ({ query }) => {
    await expect(search(query)).rejects.toMatchObject({ statusCode: 400 });
  });

  describe("reacties", () => {
    it("toont ingelogde gebruikers het aantal reacties", async () => {
      const issue = await createIssue();
      await addComment(issue.id!, "Opmerking");

      expect((await search()).items[0]).toMatchObject({ comment_count: 1 });
    });

    it("toont bezoekers het aantal reacties niet", async () => {
      const issue = await createIssue();
      await addComment(issue.id!, "Opmerking");
      setUser(null);

      expect((await search()).items[0]).not.toHaveProperty("comment_count");
    });

    it("zoekt in de tekst van reacties voor ingelogde gebruikers", async () => {
      const commented = await createIssue();
      await createIssue("Parking");
      await addComment(commented.id!, "<p>Uniekeopmerkingstekst</p>");

      expect((await search({ search: "Uniekeopmerkingstekst" })).items).toEqual(
        [
          expect.objectContaining({
            id: commented.id,
            snippets: [
              {
                text: expect.stringContaining("Uniekeopmerkingstekst"),
                source: "comment",
              },
            ],
          }),
        ],
      );
    });

    it("vindt een gewijzigde reactie op de nieuwe tekst, niet op de oude", async () => {
      const commented = await createIssue();
      const { id } = await addComment(commented.id!, "<p>Oudetekst</p>");
      setId(id);
      setBody({ body: "<p>Nieuwetekst</p>" });
      await commentRoutes.update(harness.event);

      expect((await search({ search: "Oudetekst" })).total).toBe(0);
      expect((await search({ search: "Nieuwetekst" })).total).toBe(1);
    });

    it("zoekt niet in het adres van een foto of in opmaak", async () => {
      const commented = await createIssue();
      await addComment(
        commented.id!,
        `<p><strong>Foto</strong><img src="${IMAGE_DATA_URL}"></p>`,
      );
      expect((await storedComment(commented.id!))!.body).toContain(
        "/api/images/",
      );

      expect((await search({ search: "images" })).total).toBe(0);
      expect((await search({ search: "strong" })).total).toBe(0);
      expect((await search({ search: "foto" })).total).toBe(1);
    });

    it("zoekt niet in reacties voor bezoekers", async () => {
      const commented = await createIssue();
      await addComment(commented.id!, "<p>Uniekeopmerkingstekst</p>");
      setUser(null);

      expect((await search({ search: "Uniekeopmerkingstekst" })).items).toEqual(
        [],
      );
    });
  });
});

describe("afdrukken", () => {
  async function printData(ids: string) {
    setQuery({ ids });
    return routes.print(harness.event);
  }

  beforeEach(async () => {
    await createIssue();
    const parking = await createIssue("Parking");
    await createIssue("Bridge");
    makeOldest(parking.id!);
  });

  it("geeft alleen de gevraagde, bestaande onderwerpen, het laatst gewijzigde eerst", async () => {
    const items = await printData("2,1,99");

    expect(items.map((item) => item.id)).toEqual([1, 2]);
  });

  it("geeft per onderwerp de gegevens voor de afdruk", async () => {
    const [item] = await printData("1");

    expect(item).toEqual({
      id: 1,
      slug: "safe-cycle-route",
      title: DEFAULT_TITLE,
      category_id: 1,
      geometry,
      tags: ["bike", "cafe"],
      imageUrl: imageUrl(1),
      updated_at: expect.any(String),
      excerpt: "Safe crossing",
      lastComment: null,
    });
  });

  it("geeft de laatste opmerking als korte tekst, met auteur, datum en aantal", async () => {
    await addComment(1, "<p>Eerste opmerking</p>");
    await addComment(
      1,
      `<p>Gemeente <strong>zegt</strong> toe</p><img src="/a.jpg">${" woord".repeat(60)}`,
    );

    const [item] = await printData("1");

    expect(item!.lastComment).toEqual({
      excerpt: expect.stringMatching(/^Gemeente zegt toe woord .*…$/),
      author_name: admin.name,
      created_at: expect.any(String),
      count: 2,
    });
    expect(item!.lastComment!.excerpt.length).toBeLessThanOrEqual(101);
  });

  it("slaat verwijderde opmerkingen over", async () => {
    await addComment(1, "<p>Blijft staan</p>");
    await addComment(1, "<p>Verwijderd</p>");
    db.prepare(
      "UPDATE comments SET deleted_at = CURRENT_TIMESTAMP WHERE body LIKE '%Verwijderd%'",
    ).run();

    const [item] = await printData("1");

    expect(item!.lastComment).toMatchObject({
      excerpt: "Blijft staan",
      count: 1,
    });
  });

  it("geeft een lege tekst voor een opmerking met alleen een afbeelding", async () => {
    await addComment(1, '<p><img src="/a.jpg"></p>');

    const [item] = await printData("1");

    expect(item!.lastComment).toMatchObject({ excerpt: "", count: 1 });
  });

  it("kort een lange tekst af na 16 woorden, met een beletselteken", async () => {
    db.prepare("UPDATE issues SET plain_text = ? WHERE id = 1").run(
      `${"woord ".repeat(60)}\n  einde`,
    );

    const [item] = await printData("1");

    expect(item!.excerpt).toBe(`${"woord ".repeat(16).trim()}…`);
  });

  it("geeft een lege samenvatting voor een onderwerp zonder tekst", async () => {
    db.prepare("UPDATE issues SET plain_text = '' WHERE id = 1").run();

    const [item] = await printData("1");

    expect(item!.excerpt).toBe("");
  });

  it.each([
    { invalid: "zonder ids", query: {} },
    { invalid: "met een lege lijst", query: { ids: "" } },
    { invalid: "met een id dat geen getal is", query: { ids: "1,x" } },
    { invalid: "met meerdere ids-parameters", query: { ids: ["1"] } },
  ])("weigert een verzoek $invalid met 400", async ({ query }) => {
    setQuery(query);

    await expect(routes.print(harness.event)).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("weigert een bezoeker met 401", async () => {
    setUser(null);

    await expect(printData("1")).rejects.toMatchObject({ statusCode: 401 });
  });
});

describe("locaties zoeken (gazetteer)", () => {
  async function searchLocations(query: Record<string, string>) {
    setQuery(query);
    return routes.searchLocations(harness.event);
  }

  beforeEach(async () => {
    await createIssue();
    await createIssue("Parking");
  });

  it("vindt onderwerpen op tag, met hun locatie", async () => {
    const results = await searchLocations({ search: "cafe" });

    expect(results).toHaveLength(2);
    expect(results[0]).toMatchObject({
      slug: expect.any(String),
      lat: 52.2,
      lon: 6.1,
      geometry,
    });
  });

  it("vindt onderwerpen op titel", async () => {
    expect(await searchLocations({ search: "parking" })).toHaveLength(1);
  });

  it("behandelt % als gewoon teken", async () => {
    expect(await searchLocations({ search: "100%" })).toEqual([]);
  });

  it("geeft niets zonder zoekterm", async () => {
    expect(await searchLocations({})).toEqual([]);
  });
});

describe("reacties", () => {
  let issueId: number;

  beforeEach(async () => {
    issueId = (await createIssue()).id!;
    events = [];
  });

  describe("plaatsen en tonen", () => {
    it("slaat een reactie op zonder scripts, met de naam van de auteur", async () => {
      const comment = await addComment(
        issueId,
        "<p>Important note</p><script>alert(1)</script>",
      );

      expect(comment).toMatchObject({
        issue_id: issueId,
        author_id: admin.id,
        author_name: admin.name,
        body: "<p>Important note</p>",
        is_deleted: false,
        deleted_at: null,
      });
    });

    it("meldt een nieuwe reactie", async () => {
      const comment = await addComment(issueId, "<p>Important note</p>");

      expect(lastEvent()).toEqual({
        name: "comment:created",
        payload: expect.objectContaining({
          id: comment.id,
          createdBy: admin.name,
          createdByUserId: admin.id,
        }),
      });
    });

    it("toont de reacties bij het onderwerp", async () => {
      const comment = await addComment(issueId, "<p>Important note</p>");
      setId(issueId);

      expect(await commentRoutes.list(harness.event)).toEqual([
        expect.objectContaining({
          id: comment.id,
          issue_id: issueId,
          author_name: admin.name,
          body: "<p>Important note</p>",
        }),
      ]);
    });

    // Na het verwijderen van HTML en spaties moet er tekst over zijn.
    it.each([
      { invalid: "zonder tekst", body: {} },
      { invalid: "met een lege tekst", body: { body: "" } },
      { invalid: "met alleen spaties", body: { body: "   " } },
      {
        invalid: "met alleen een script",
        body: { body: "<script>bad()</script>" },
      },
    ])("weigert een reactie $invalid met 400", async ({ body }) => {
      setId(issueId);
      setBody(body);

      await expect(commentRoutes.create(harness.event)).rejects.toMatchObject({
        statusCode: 400,
      });
    });
  });

  describe("toegang", () => {
    it.each([{ action: "update" as const }, { action: "remove" as const }])(
      "weigert $action van een reactie door een bezoeker met 401",
      async ({ action }) => {
        const comment = await addComment(issueId, "Valid comment");
        setUser(null);
        setId(comment.id);
        setBody({ body: "Modified" });

        await expect(
          commentRoutes[action](harness.event),
        ).rejects.toMatchObject({ statusCode: 401 });
      },
    );

    it.each([{ action: "create" as const }, { action: "list" as const }])(
      "weigert $action van reacties bij een onderwerp door een bezoeker met 401",
      async ({ action }) => {
        setUser(null);
        setId(issueId);
        setBody({ body: "Modified" });

        await expect(
          commentRoutes[action](harness.event),
        ).rejects.toMatchObject({ statusCode: 401 });
      },
    );

    it.each([{ action: "update" as const }, { action: "remove" as const }])(
      "weigert $action door iemand anders dan de auteur met 403",
      async ({ action }) => {
        const comment = await addComment(issueId, "Author comment");
        setUser(otherUser);
        setId(comment.id);
        setBody({ body: "Hacked comment" });

        await expect(
          commentRoutes[action](harness.event),
        ).rejects.toMatchObject({ statusCode: 403 });
      },
    );

    it.each([{ role: "admin" }, { role: "superadmin" }])(
      "laat een $role de reactie van een ander wijzigen",
      async ({ role }) => {
        const comment = await addComment(issueId, "Author comment");
        setUser({ ...secondAdmin, role });
        setId(comment.id);
        setBody({ body: "Changed by admin" });

        expect((await commentRoutes.update(harness.event)).body).toBe(
          "Changed by admin",
        );
        expect(lastEvent()).toEqual({
          name: "comment:modified",
          payload: expect.objectContaining({
            id: comment.id,
            body: "Changed by admin",
            modifiedBy: secondAdmin.name,
            modifiedByUserId: secondAdmin.id,
          }),
        });
      },
    );
  });

  describe("verwijderen", () => {
    let commentId: number;

    beforeEach(async () => {
      commentId = (await addComment(issueId, "Original message")).id;
      setId(commentId);
      events = [];
    });

    it("verwijdert standaard zacht en meldt dat", async () => {
      expect(await commentRoutes.remove(harness.event)).toEqual({
        id: commentId,
        deleted: true,
        soft: true,
      });
      expect(lastEvent()).toEqual({
        name: "comment:deleted",
        payload: expect.objectContaining({
          id: commentId,
          issue_id: issueId,
          deletedBy: admin.name,
          deletedByUserId: admin.id,
          soft: true,
        }),
      });
    });

    it("toont een zacht verwijderde reactie als [deleted comment]", async () => {
      await commentRoutes.remove(harness.event);

      expect(await storedComment(commentId)).toMatchObject({
        is_deleted: true,
        deleted_at: expect.any(String),
        body: "[deleted comment]",
      });
    });

    it("toont een zacht verwijderde reactie ook zo in de lijst", async () => {
      await commentRoutes.remove(harness.event);
      setId(issueId);

      expect((await commentRoutes.list(harness.event))[0]).toMatchObject({
        id: commentId,
        body: "[deleted comment]",
        is_deleted: true,
      });
    });

    it("laat een verwijderde reactie niet meer wijzigen", async () => {
      await commentRoutes.remove(harness.event);
      setBody({ body: "Trying to edit deleted comment" });

      await expect(commentRoutes.update(harness.event)).rejects.toMatchObject({
        statusCode: 400,
        message: "Cannot edit a deleted comment",
      });
    });

    it("verwijdert hard als een beheerder daarom vraagt", async () => {
      setQuery({ hard: "true" });

      expect(await commentRoutes.remove(harness.event)).toEqual({
        id: commentId,
        deleted: true,
        soft: false,
      });
      expect(lastEvent()!.payload).toMatchObject({
        id: commentId,
        issue_id: issueId,
        soft: false,
      });
      expect(await storedComment(commentId)).toBeNull();
    });

    it("kan zacht verwijderde reacties weglaten uit de lijst", async () => {
      const kept = await addComment(issueId, "Comment 2");
      setId(commentId);
      await commentRoutes.remove(harness.event);
      const { getCommentsForIssue } = await import("../server/utils/comments");

      const activeOnly = getCommentsForIssue(db, issueId, {
        includeDeleted: false,
      });

      expect(activeOnly.map((comment) => comment.id)).toEqual([kept.id]);
    });
  });

  describe("samenhang met gebruikers en onderwerpen", () => {
    it("behoudt een reactie zonder auteur als de gebruiker wordt verwijderd", async () => {
      db.prepare(
        "INSERT INTO users (id, username, password_hash, name) VALUES (5, 'tempuser', 'hash', 'Temp User')",
      ).run();
      setUser({
        id: 5,
        username: "tempuser",
        name: "Temp User",
        role: "contributor",
      });
      const comment = await addComment(issueId, "Comment by temp user");
      expect(comment).toMatchObject({ author_id: 5, author_name: "Temp User" });

      db.prepare("DELETE FROM users WHERE id = 5").run();

      expect(await storedComment(comment.id)).toMatchObject({
        id: comment.id,
        author_id: null,
        author_name: null,
        body: "Comment by temp user",
      });
    });

    it("verwijdert de reacties als het onderwerp wordt verwijderd", async () => {
      const comment = await addComment(issueId, "Comment on issue");
      setId(issueId);

      await routes.remove(harness.event);

      // ON DELETE CASCADE in de database.
      expect(
        db
          .prepare("SELECT COUNT(*) AS count FROM comments WHERE issue_id = ?")
          .get(issueId),
      ).toEqual({ count: 0 });
      expect(await storedComment(comment.id)).toBeNull();
    });

    it("noemt in meldingen de gebruikersnaam als de weergavenaam ontbreekt", async () => {
      setUser({ id: admin.id, username: admin.username, role: "admin" });

      const comment = await addComment(issueId, "Created by nameless");
      setId(comment.id);
      setBody({ body: "Updated by nameless" });
      await commentRoutes.update(harness.event);
      await commentRoutes.remove(harness.event);

      expect(events.map((event) => event.payload)).toEqual([
        expect.objectContaining({ createdBy: admin.username }),
        expect.objectContaining({ modifiedBy: admin.username }),
        expect.objectContaining({ deletedBy: admin.username }),
      ]);
    });
  });

  describe("ongeldige en onbekende id's", () => {
    const allActions = [
      { action: "update" as const },
      { action: "remove" as const },
      { action: "list" as const },
      { action: "create" as const },
    ];

    it.each(allActions)(
      "weigert $action met een ongeldig id met 400",
      async ({ action }) => {
        setId("invalid-nan");

        await expect(
          commentRoutes[action](harness.event),
        ).rejects.toMatchObject({ statusCode: 400 });
      },
    );

    it.each(allActions)(
      "geeft 404 op $action voor een onbekend id",
      async ({ action }) => {
        setId(999999);
        setBody({ body: "Valid body" });

        await expect(
          commentRoutes[action](harness.event),
        ).rejects.toMatchObject({ statusCode: 404 });
      },
    );
  });
});
