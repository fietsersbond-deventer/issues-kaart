// Meerdere onderwerpen tegelijk een categorie of tags geven.
// Opzet en testdata: helpers/issueRoutes. Elk nieuw onderwerp heeft categorie 1
// en de tags "bike" en "cafe"; categorie 2 bestaat ook.
import { describe, expect, it, vi } from "vitest";
import { admin, member } from "../../helpers/server";
import {
  context,
  setupIssueRoutes,
  routes,
  events,
  setBody,
  setUser,
  createIssue,
  makeOldest,
  storedColumn,
} from "../../helpers/issueRoutes";

vi.mock("../../../server/utils/db", () => ({ getDb: () => context.db }));

setupIssueRoutes();

/** Met "bike" en "cafe" erbij precies het maximum van 10. */
const EIGHT_TAGS = ["t1", "t2", "t3", "t4", "t5", "t6", "t7", "t8"];

describe("meerdere onderwerpen tegelijk wijzigen", () => {
  async function updateMany(body: unknown) {
    setBody(body);
    return routes.updateMany(context.harness.event);
  }

  function tagsOf(issueId: number) {
    return context.db
      .prepare(
        "SELECT tag FROM issue_tags JOIN tags ON tags.id = tag_id WHERE issue_id = ? ORDER BY tag",
      )
      .all(issueId)
      .map((row) => row.tag);
  }

  it("geeft alleen de gevraagde onderwerpen de categorie en laat hun tags staan", async () => {
    const first = await createIssue("First");
    const second = await createIssue("Second");
    const other = await createIssue("Other");

    await updateMany({ ids: [first.id, second.id], category_id: 2 });

    expect(storedColumn(first.id, "category_id")).toBe(2);
    expect(storedColumn(second.id, "category_id")).toBe(2);
    expect(storedColumn(other.id, "category_id")).toBe(1);
    expect(tagsOf(first.id)).toEqual(["bike", "cafe"]);
  });

  it("voegt tags toe, haalt tags weg en laat de categorie staan", async () => {
    const issue = await createIssue();

    await updateMany({
      ids: [issue.id],
      addTags: ["New", "cafe"],
      removeTags: ["bike", "unknown"],
    });

    expect(tagsOf(issue.id)).toEqual(["cafe", "new"]);
    expect(storedColumn(issue.id, "category_id")).toBe(1);
  });

  it("legt vast wie het onderwerp wijzigde en wanneer", async () => {
    const issue = await createIssue();
    makeOldest(issue.id);
    setUser(member);

    await updateMany({ ids: [issue.id], category_id: 2 });

    expect(storedColumn(issue.id, "updated_by_user_id")).toBe(member.id);
    expect(storedColumn(issue.id, "updated_at")).not.toBe(
      "2000-01-01 00:00:00",
    );
  });

  it("slaat dubbele en onbekende id's over en stuurt één melding voor de rest", async () => {
    const first = await createIssue("First");
    const second = await createIssue("Second");
    events.length = 0;

    const result = await updateMany({
      ids: [first.id, second.id, first.id, 999],
      category_id: 2,
    });

    expect(result).toEqual({ ids: [first.id, second.id] });
    expect(events).toEqual([
      {
        name: "issues:modified",
        payload: {
          ids: [first.id, second.id],
          modifiedBy: admin.name,
          modifiedByUserId: admin.id,
        },
      },
    ]);
  });

  it("meldt een nieuwe tag, zodat iedereen de lijst met tags ververst", async () => {
    const issue = await createIssue();
    events.length = 0;

    await updateMany({ ids: [issue.id], addTags: ["new"] });

    expect(events.map((event) => event.name)).toEqual([
      "tags:changed",
      "issues:modified",
    ]);
  });

  it("stuurt geen melding en maakt geen tag als geen enkel onderwerp bestaat", async () => {
    events.length = 0;

    expect(await updateMany({ ids: [999], addTags: ["new"] })).toEqual({
      ids: [],
    });

    expect(events).toEqual([]);
    expect(context.db.prepare("SELECT tag FROM tags").all()).toEqual([]);
  });

  it("staat precies 10 tags toe", async () => {
    const issue = await createIssue();
    await updateMany({ ids: [issue.id], addTags: EIGHT_TAGS });
    expect(tagsOf(issue.id)).toHaveLength(10);
  });

  it("wijzigt niets als een van de onderwerpen meer dan 10 tags krijgt", async () => {
    const full = await createIssue("Full");
    const roomy = await createIssue("Roomy");
    await updateMany({ ids: [full.id], addTags: EIGHT_TAGS });
    events.length = 0;

    await expect(
      updateMany({
        ids: [roomy.id, full.id],
        category_id: 2,
        addTags: ["eleventh"],
      }),
    ).rejects.toMatchObject({
      statusCode: 422,
      message: "Niets gewijzigd: 1 van de 2 zouden meer dan 10 tags krijgen",
    });

    expect(tagsOf(roomy.id)).toEqual(["bike", "cafe"]);
    expect(storedColumn(roomy.id, "category_id")).toBe(1);
    expect(events).toEqual([]);
  });

  it("weigert een nieuwe tag van wie geen tags mag aanmaken, maar staat een bestaande toe", async () => {
    const issue = await createIssue();
    context.db.exec(
      "UPDATE admin_sections SET open_to_users = 0 WHERE section = 'tags'",
    );
    setUser(member);

    await expect(
      updateMany({ ids: [issue.id], addTags: ["new"] }),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(await updateMany({ ids: [issue.id], addTags: ["bike"] })).toEqual({
      ids: [issue.id],
    });
  });

  it("weigert een bezoeker die niet is ingelogd", async () => {
    setUser(null);
    await expect(
      updateMany({ ids: [1], category_id: 2 }),
    ).rejects.toMatchObject({ statusCode: 401 });
  });

  it.each([
    { invalid: "zonder ids", body: { category_id: 2 } },
    { invalid: "zonder wijziging", body: { ids: [1] } },
    {
      invalid: "met lege lijsten met tags",
      body: { ids: [1], addTags: [], removeTags: [] },
    },
    {
      invalid: "met een onbekende categorie",
      body: { ids: [1], category_id: 99 },
    },
    {
      invalid: "met een categorie als tekst",
      body: { ids: [1], category_id: "2" },
    },
    { invalid: "met tags als tekst", body: { ids: [1], addTags: "bike" } },
    { invalid: "zonder body", body: null },
  ])("weigert een verzoek $invalid met 400", async ({ body }) => {
    await expect(updateMany(body)).rejects.toMatchObject({ statusCode: 400 });
  });
});
