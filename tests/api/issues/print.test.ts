// Gegevens voor het afdrukken van onderwerpen.
// Opzet en testdata: helpers/issueRoutes.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { admin } from "../../helpers/server";
import {
  context,
  setupIssueRoutes,
  geometry,
  imageUrl,
  routes,
  setUser,
  setQuery,
  createIssue,
  makeOldest,
  addComment,
  DEFAULT_TITLE,
} from "../../helpers/issueRoutes";

vi.mock("../../../server/utils/db", () => ({ getDb: () => context.db }));

setupIssueRoutes();

describe("afdrukken", () => {
  async function printData(ids: string) {
    setQuery({ ids });
    return routes.print(context.harness.event);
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
    context.db
      .prepare(
        "UPDATE comments SET deleted_at = CURRENT_TIMESTAMP WHERE body LIKE '%Verwijderd%'",
      )
      .run();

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
    context.db
      .prepare("UPDATE issues SET plain_text = ? WHERE id = 1")
      .run(`${"woord ".repeat(60)}\n  einde`);

    const [item] = await printData("1");

    expect(item!.excerpt).toBe(`${"woord ".repeat(16).trim()}…`);
  });

  it("geeft een lege samenvatting voor een onderwerp zonder tekst", async () => {
    context.db.prepare("UPDATE issues SET plain_text = '' WHERE id = 1").run();

    const [item] = await printData("1");

    expect(item!.excerpt).toBe("");
  });

  it.each([
    { invalid: "zonder ids", query: {} },
    { invalid: "met een lege lijst", query: { ids: "" } },
    { invalid: "met een id dat geen getal is", query: { ids: "1,x" } },
    { invalid: "met meerdere ids-parameters", query: { ids: ["1"] } },
  ])("weigert een request $invalid met 400", async ({ query }) => {
    setQuery(query);

    await expect(routes.print(context.harness.event)).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("weigert een bezoeker met 401", async () => {
    setUser(null);

    await expect(printData("1")).rejects.toMatchObject({ statusCode: 401 });
  });
});
