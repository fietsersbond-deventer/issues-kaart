// Onderwerpen aanmaken en de lijst van onderwerpen.
// Opzet en testdata: helpers/issueRoutes.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { admin, member } from "../../helpers/server";
import {
  context,
  setupIssueRoutes,
  geometry,
  imageUrl,
  routes,
  lastEvent,
  eventsNamed,
  events,
  setUser,
  setBody,
  createIssue,
  makeInternal,
  validIssueBody,
  updateIssue,
  issueCount,
  storedColumn,
  list,
  DEFAULT_TITLE,
} from "../../helpers/issueRoutes";

vi.mock("../../../server/utils/db", () => ({ getDb: () => context.db }));

setupIssueRoutes();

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

    const issue = await routes.create(context.harness.event);

    expect(issue.tags).toEqual([]);
    expect(
      context.db
        .prepare("SELECT * FROM issue_tags WHERE issue_id = ?")
        .all(issue.id!),
    ).toEqual([]);
  });

  it("geeft een onderwerp zonder afbeelding geen afbeeldings-URL", async () => {
    setBody(validIssueBody({ description: "<p>Beschrijving</p>" }));

    expect((await routes.create(context.harness.event)).imageUrl).toBeNull();
  });

  // Elk verplicht veld (titel, beschrijving, geometrie) ontbreekt een keer.
  it.each([
    { missing: "alles", body: {} },
    { missing: "de geometrie", body: { title: "x", description: "x" } },
    { missing: "de beschrijving", body: { title: "x", geometry } },
    { missing: "de titel", body: { description: "x", geometry } },
  ])("weigert een onderwerp zonder $missing met 400", async ({ body }) => {
    setBody(body);

    await expect(routes.create(context.harness.event)).rejects.toMatchObject({
      statusCode: 400,
    });
    expect(events).toEqual([]);
  });
});

describe("nieuwe tags zonder rechten op tags", () => {
  beforeEach(() => {
    context.db.exec(
      "UPDATE admin_sections SET open_to_users = 0 WHERE section = 'tags'",
    );
    context.db.exec("INSERT INTO tags (tag, label) VALUES ('bike', 'Bike')");
    setUser(member);
  });

  it("weigert een nieuw onderwerp met een nieuwe tag met 403", async () => {
    setBody(validIssueBody({ tags: ["nieuw"] }));

    await expect(routes.create(context.harness.event)).rejects.toMatchObject({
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

    expect((await routes.create(context.harness.event)).tags).toEqual(["bike"]);
  });

  it("laat een admin wel nieuwe tags aanmaken", async () => {
    setUser(admin);
    setBody(validIssueBody({ tags: ["nieuw"] }));

    expect((await routes.create(context.harness.event)).tags).toEqual([
      "nieuw",
    ]);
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
    const { description } = context.db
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

  describe("met een interne tag", () => {
    // Het onderwerp heeft de tags "bike" en "cafe".
    beforeEach(async () => {
      await createIssue();
      makeInternal("cafe");
    });

    it("toont een ingelogde gebruiker alle tags", async () => {
      setUser(member);

      expect((await list())[0]!.tags).toEqual(["bike", "cafe"]);
    });

    it("toont een bezoeker het onderwerp zonder de interne tag", async () => {
      setUser(null);

      expect((await list())[0]!.tags).toEqual(["bike"]);
    });

    it("vindt voor een bezoeker niets met een filter op de interne tag", async () => {
      expect(await list({ tag: "cafe" })).toHaveLength(1);

      setUser(null);

      expect(await list({ tag: "cafe" })).toEqual([]);
    });
  });
});
