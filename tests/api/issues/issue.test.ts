// Eén onderwerp ophalen, wijzigen en verwijderen.
// Opzet en testdata: helpers/issueRoutes.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { admin, member } from "../../helpers/server";
import {
  context,
  setupIssueRoutes,
  geometry,
  IMAGE_DATA_URL,
  OTHER_IMAGE_DATA_URL,
  imageUrl,
  routes,
  lastEvent,
  eventsNamed,
  events,
  setUser,
  setId,
  setBody,
  createIssue,
  makeInternal,
  validIssueBody,
  updateIssue,
  issueCount,
  storedColumn,
  search,
  list,
  imageUrlsShown,
  DEFAULT_TITLE,
} from "../../helpers/issueRoutes";

vi.mock("../../../server/utils/db", () => ({ getDb: () => context.db }));

setupIssueRoutes();

describe("onderwerp ophalen", () => {
  it("geeft geometrie, gesorteerde tags en afbeeldings-URL terug", async () => {
    const issue = await createIssue();

    expect(await routes.get(context.harness.event)).toMatchObject({
      updated_at: expect.any(String),
      geometry,
      tags: ["bike", "cafe"],
      imageUrl: imageUrl(issue.id!),
    });
  });

  it("vindt een onderwerp op een numeriek id met voorloopnullen", async () => {
    const issue = await createIssue();
    setId(`00${issue.id}`);

    expect(await routes.get(context.harness.event)).toMatchObject({
      id: issue.id,
      slug: issue.slug,
    });
  });

  it("vindt een onderwerp op zijn slug", async () => {
    const issue = await createIssue();
    setId(issue.slug!);

    expect(await routes.get(context.harness.event)).toMatchObject({
      id: issue.id,
    });
  });

  it("toont een interne tag alleen aan ingelogde gebruikers", async () => {
    await createIssue();
    makeInternal("cafe");

    expect((await routes.get(context.harness.event)).tags).toEqual([
      "bike",
      "cafe",
    ]);
    setUser(null);
    expect((await routes.get(context.harness.event)).tags).toEqual(["bike"]);
  });

  it("toont voor een oud onderwerp zonder wijzigingsdatum de aanmaakdatum", async () => {
    const issue = await createIssue();
    context.db
      .prepare("UPDATE issues SET updated_at = NULL WHERE id = ?")
      .run(issue.id!);

    const legacy = await routes.get(context.harness.event);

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
    expect((await routes.get(context.harness.event)).imageUrl).toBeNull();
  });

  it("legt vast wie het onderwerp wijzigde", async () => {
    const updated = await updateEverythingAsMember();

    expect(storedColumn(updated.id!, "updated_by_user_id")).toBe(member.id);
    expect(await routes.updatedBy(context.harness.event)).toMatchObject({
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

    await expect(routes.updatedBy(context.harness.event)).rejects.toMatchObject(
      {
        statusCode: 401,
      },
    );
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
      events.length = 0;
      setBody(validIssueBody({ title: "Niet opslaan", slug: 123 }));

      await expect(routes[action](context.harness.event)).rejects.toMatchObject(
        {
          statusCode: 400,
        },
      );

      expect(issueCount()).toBe(1);
      expect((await routes.get(context.harness.event)).title).toBe(
        DEFAULT_TITLE,
      );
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

      await expect(routes[action](context.harness.event)).rejects.toMatchObject(
        {
          statusCode: 400,
        },
      );
    },
  );

  it.each(actions)(
    "draait $action helemaal terug als het opslaan van tags mislukt, zonder melding",
    async ({ action }) => {
      await createIssue();
      context.db.exec(
        "CREATE TRIGGER fail_tag BEFORE INSERT ON issue_tags BEGIN SELECT RAISE(ABORT, 'tag failure'); END",
      );
      events.length = 0;
      setBody(validIssueBody({ title: "Must roll back", tags: ["new"] }));

      await expect(routes[action](context.harness.event)).rejects.toThrow(
        "tag failure",
      );

      expect(context.db.prepare("SELECT title FROM issues").all()).toEqual([
        { title: DEFAULT_TITLE },
      ]);
      expect((await routes.get(context.harness.event)).tags).toEqual([
        "bike",
        "cafe",
      ]);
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
      events.length = 0;

      await expect(routes[action](context.harness.event)).rejects.toMatchObject(
        {
          statusCode: 401,
        },
      );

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

    await expect(routes[action](context.harness.event)).rejects.toMatchObject({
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

    await expect(routes[action](context.harness.event)).rejects.toMatchObject({
      statusCode: 404,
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
      context.db
        .prepare("UPDATE issues SET image_version = ? WHERE id = ?")
        .run(STORED_VERSION, created.id!);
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

    expect(await routes.remove(context.harness.event)).toEqual({
      id: String(issue.id),
    });

    await expect(routes.get(context.harness.event)).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it("verwijdert de tagkoppelingen", async () => {
    await createIssue();

    await routes.remove(context.harness.event);

    expect(context.db.prepare("SELECT * FROM issue_tags").all()).toEqual([]);
  });

  it("meldt welk onderwerp door wie is verwijderd", async () => {
    const issue = await createIssue();

    await routes.remove(context.harness.event);

    expect(lastEvent()).toEqual({
      name: "issue:deleted",
      payload: expect.objectContaining({ id: issue.id, deletedBy: admin.name }),
    });
  });
});
