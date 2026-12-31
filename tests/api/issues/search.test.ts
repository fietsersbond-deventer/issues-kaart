// Zoeken in onderwerpen en in de gazetteer.
// Opzet en testdata: helpers/issueRoutes.
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  context,
  setupIssueRoutes,
  geometry,
  IMAGE_DATA_URL,
  imageUrl,
  routes,
  commentRoutes,
  setUser,
  setId,
  setBody,
  setQuery,
  createIssue,
  makeInternal,
  validIssueBody,
  makeOldest,
  search,
  storedComment,
  addComment,
} from "../../helpers/issueRoutes";

vi.mock("../../../server/utils/db", () => ({ getDb: () => context.db }));

setupIssueRoutes();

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
      context.db
        .prepare("UPDATE issues SET category_id = 2 WHERE id = ?")
        .run(parking.id!);
      context.db
        .prepare(
          "DELETE FROM issue_tags WHERE issue_id = ? AND tag_id = (SELECT id FROM tags WHERE tag = 'bike')",
        )
        .run(parking.id!);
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
      await commentRoutes.update(context.harness.event);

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

describe("zoeken met een interne tag", () => {
  // Het onderwerp heeft de tags "bike" en "cafe".
  beforeEach(async () => {
    await createIssue();
    makeInternal("cafe");
  });

  it("toont een ingelogde gebruiker alle tags", async () => {
    expect((await search()).items[0]!.tags).toEqual(["bike", "cafe"]);
  });

  it("toont een bezoeker het onderwerp zonder de interne tag", async () => {
    setUser(null);

    expect((await search()).items[0]!.tags).toEqual(["bike"]);
  });

  it("vindt het onderwerp op de tag alleen na inloggen", async () => {
    expect((await search({ search: "cafe" })).total).toBe(1);

    setUser(null);

    expect((await search({ search: "cafe" })).total).toBe(0);
  });

  it("negeert de interne tag in het filter van een bezoeker", async () => {
    setBody(validIssueBody({ title: "Zonder tags" }));
    await routes.create(context.harness.event);
    expect((await search({ tag: "cafe" })).total).toBe(1);

    setUser(null);

    expect((await search({ tag: "cafe" })).total).toBe(2);
    expect((await search({ tag: "bike+cafe" })).total).toBe(1);
  });
});

describe("locaties zoeken (gazetteer)", () => {
  async function searchLocations(query: Record<string, string>) {
    setQuery(query);
    return routes.searchLocations(context.harness.event);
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

  it("vindt voor een bezoeker niets op een interne tag", async () => {
    makeInternal("cafe");
    setUser(null);

    expect(await searchLocations({ search: "cafe" })).toEqual([]);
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
