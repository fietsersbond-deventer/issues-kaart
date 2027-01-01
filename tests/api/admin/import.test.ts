// De routes /api/admin/import en /api/admin/import/image.
//
// Echt: de routes, de importcode, sharp, een gemigreerde in-memory database en
// een tijdelijke map voor afbeeldingen. Mocks: de H3-functies (readBody, getHeader,
// readRawBody) via routeHarness, fetch en dns.lookup.
import type { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getEmitter } from "../../../server/utils/getEmitter";
import { MAX_IMAGE_BYTES } from "../../../server/utils/downloadImage";
import { mkdtempSync, rmSync, readdirSync } from "node:fs";
import {
  setImportImageDirectory,
  storeImportImage,
} from "../../../server/utils/importImages";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  admin,
  member,
  routeHarness,
  migratedDatabase,
  seed,
} from "../../helpers/server";
import {
  SEEDED_CATEGORY_COUNT,
  ROUTES_CATEGORY_ID,
  PARKING_CATEGORY_ID,
  STORED_IMAGE_TAG,
  MISSING_IMAGE_ID,
  settings,
  collection,
  featureCollection,
  png,
  imageResponse,
  stubFetch,
  fakeLookup,
} from "../../helpers/importData";

let db: DatabaseSync;
vi.mock("../../../server/utils/db", () => ({ getDb: () => db }));
vi.mock("node:dns/promises", () => ({
  lookup: (host: string) => fakeLookup(host),
}));

describe("importroutes", () => {
  let h: ReturnType<typeof routeHarness>;
  let importRoute: typeof import("../../../server/api/admin/import/index.post").default;
  let imageRoute: typeof import("../../../server/api/admin/import/image.post").default;

  let directory: string;
  /** De bytes die readRawBody teruggeeft bij een upload van een afbeelding. */
  let rawBody: Buffer | undefined;
  /** De meldingen "issues:imported" die tijdens de test zijn verstuurd. */
  let importEvents: unknown[];
  const recordImportEvent = (payload: unknown) => importEvents.push(payload);

  beforeEach(async () => {
    h = routeHarness();
    db = await migratedDatabase();
    seed(db);
    directory = mkdtempSync(join(tmpdir(), "import-images-"));
    setImportImageDirectory(directory);
    rawBody = undefined;
    importEvents = [];
    getEmitter().on("issues:imported", recordImportEvent);
    vi.stubGlobal("readRawBody", async () => rawBody);
    importRoute = (await import("../../../server/api/admin/import/index.post"))
      .default;
    imageRoute = (await import("../../../server/api/admin/import/image.post"))
      .default;
  });
  afterEach(() => {
    getEmitter().off("issues:imported", recordImportEvent);
    db.close();
    vi.unstubAllGlobals();
    rmSync(directory, { recursive: true, force: true });
  });

  /**
   * Een import-request voor `collection()`: "Oversteek" naar de bestaande
   * categorie Parking, "Route" naar een nieuwe categorie "Fietsroutes".
   */
  const request = (overrides: Record<string, unknown> = {}) => ({
    geojson: collection(),
    settings: settings({
      titleField: "naam",
      categoryField: "soort",
      htmlField: null,
      fields: ["info"],
    }),
    mappings: {
      Oversteek: { category_id: PARKING_CATEGORY_ID },
      Route: { name: "Fietsroutes", color: "#0177a9" },
    },
    ...overrides,
  });

  /** Instellingen die het veld "html" als HTML-beschrijving gebruiken. */
  const htmlSettings = () =>
    settings({ categoryField: "soort", htmlField: "html", fields: [] });

  async function importRequest(overrides: Record<string, unknown> = {}) {
    h.input.body = request(overrides);
    return importRoute(h.event);
  }

  function issueCount() {
    return (
      db.prepare("SELECT COUNT(*) AS n FROM issues").get() as { n: number }
    ).n;
  }

  function categoryCount() {
    return (
      db.prepare("SELECT COUNT(*) AS n FROM categories").get() as { n: number }
    ).n;
  }

  function descriptionOf(issueId: number) {
    return (
      db
        .prepare("SELECT description FROM issues WHERE id = ?")
        .get(issueId) as { description: string }
    ).description;
  }

  /** De tags van een onderwerp, alfabetisch. */
  function tagsOf(issueId: number) {
    return (
      db
        .prepare(
          "SELECT t.tag FROM issue_tags it JOIN tags t ON t.id = it.tag_id WHERE it.issue_id = ? ORDER BY t.tag",
        )
        .all(issueId) as { tag: string }[]
    ).map(({ tag }) => tag);
  }

  describe("toegang", () => {
    // Importeren staat standaard dicht voor gewone gebruikers.
    it.each([
      { route: "import", user: null, who: "niet ingelogd", status: 401 },
      { route: "import", user: member, who: "geen beheerder", status: 403 },
      { route: "image", user: null, who: "niet ingelogd", status: 401 },
      { route: "image", user: member, who: "geen beheerder", status: 403 },
    ])(
      "de route $route geeft $status als de gebruiker $who is",
      async ({ route, user, status }) => {
        h.event.context.user = user;
        const handler = route === "import" ? importRoute : imageRoute;
        await expect(handler(h.event)).rejects.toMatchObject({
          statusCode: status,
        });
      },
    );

    it("laat een gewone gebruiker importeren als het onderdeel open staat", async () => {
      db.exec(
        "UPDATE admin_sections SET open_to_users = 1 WHERE section = 'import'",
      );
      h.event.context.user = member;

      expect(await importRequest({ fileName: "kaart.geojson" })).toMatchObject({
        issues: 3,
      });
    });
  });

  describe("een geslaagde import", () => {
    it("geeft een overzicht met aantallen en de importtag terug", async () => {
      // 3 onderwerpen: de brug en de twee lijnen van de MultiLineString.
      expect(await importRequest({ fileName: "kaart.geojson" })).toEqual({
        issues: 3,
        categories: 1,
        tag: expect.stringMatching(/^import-\d{8}-\d{4}$/),
        issuesWithImage: 0,
        images: 0,
        removedImages: 0,
        newTags: 0,
      });
    });

    it("geeft alle onderwerpen één importtag met bestandsnaam en importeur", async () => {
      const { tag } = await importRequest({ fileName: "kaart.geojson" });
      expect(
        db
          .prepare(
            "SELECT it.issue_id, t.label, t.description FROM issue_tags it JOIN tags t ON t.id = it.tag_id WHERE t.tag = ? ORDER BY it.issue_id",
          )
          .all(tag),
      ).toEqual(
        [1, 2, 3].map((issue_id) => ({
          issue_id,
          label: expect.stringMatching(/^Import kaart\.geojson \(/),
          description: expect.stringContaining(`door ${admin.name}`),
        })),
      );
    });

    it("noemt het bestand 'bestand' als de bestandsnaam ontbreekt", async () => {
      await importRequest();
      expect(
        db.prepare("SELECT label FROM tags WHERE tag LIKE 'import-%'").get(),
      ).toEqual({ label: expect.stringMatching(/^Import bestand \(/) });
    });

    it("slaat titels op met unieke slugs en de gekoppelde categorie", async () => {
      await importRequest();
      expect(
        db
          .prepare(
            "SELECT i.title, i.slug, cat.name AS category FROM issues i JOIN categories cat ON cat.id = i.category_id ORDER BY i.id",
          )
          .all(),
      ).toEqual([
        { title: "Brug", slug: "brug", category: "Parking" },
        { title: "Knelpunt", slug: "knelpunt", category: "Fietsroutes" },
        { title: "Knelpunt", slug: "knelpunt-2", category: "Fietsroutes" },
      ]);
    });

    it("slaat de beschrijving, de platte tekst en de beheerder als bewerker op", async () => {
      await importRequest();
      expect(
        db
          .prepare(
            "SELECT description, plain_text, updated_by_user_id FROM issues WHERE id = 1",
          )
          .get(),
      ).toMatchObject({
        description: "<h3>info</h3><p>a &lt; b<br />regel 2</p>",
        plain_text: expect.stringContaining("regel 2"),
        updated_by_user_id: admin.id,
      });
    });

    it("maakt een nieuwe categorie aan met de kleur in hoofdletters", async () => {
      await importRequest();
      expect(
        db
          .prepare("SELECT color FROM categories WHERE name = 'Fietsroutes'")
          .get(),
      ).toEqual({ color: "#0177A9" });
    });

    it("stuurt één melding voor de hele import", async () => {
      await importRequest();
      expect(importEvents).toEqual([
        { count: 3, createdBy: admin.name, createdByUserId: admin.id },
      ]);
    });

    it("maakt één categorie als meerdere waarden dezelfde nieuwe naam krijgen", async () => {
      // "Nieuw" en "nieuw " zijn dezelfde naam; de eerste kleur wint.
      const result = await importRequest({
        mappings: {
          Oversteek: { name: "Nieuw", color: "#E31E1EFF" },
          Route: { name: "nieuw ", color: "#FFD503" },
        },
      });
      expect(result).toMatchObject({ issues: 3, categories: 1 });
      expect(
        db
          .prepare("SELECT name, color FROM categories WHERE id > ?")
          .all(SEEDED_CATEGORY_COUNT),
      ).toEqual([{ name: "Nieuw", color: "#E31E1E" }]);
    });

    it("verwijdert scripts uit het HTML-veld maar houdt afbeeldingen", async () => {
      const geojson = collection();
      geojson.features[0]!.properties!.html =
        '<script>x()</script><img src="data:image/png;base64,AA">';
      await importRequest({ geojson, settings: htmlSettings() });
      expect(descriptionOf(1)).toMatch(STORED_IMAGE_TAG);
    });
  });

  describe("tags per waarde van het tagveld", () => {
    const tagSettings = settings({
      titleField: "naam",
      categoryField: "soort",
      tagField: "soort",
      fields: ["info"],
    });

    /**
     * Importeert met een bestaande tag "gevaarlijk". "Oversteek" krijgt die tag
     * plus "Nieuwe Tag" en "nieuwe-tag", die allebei de tag nieuwe-tag worden.
     */
    async function importWithTags() {
      db.exec(
        "INSERT INTO tags (tag, label) VALUES ('gevaarlijk', 'Gevaarlijk')",
      );
      return importRequest({
        settings: tagSettings,
        tagMappings: {
          Oversteek: ["Gevaarlijk", "Nieuwe Tag", "nieuwe-tag"],
          Route: [],
        },
      });
    }

    it("geeft een onderwerp de gekozen tags naast de importtag", async () => {
      const { tag } = await importWithTags();
      expect(tagsOf(1)).toEqual(["gevaarlijk", tag, "nieuwe-tag"]);
    });

    it("geeft een waarde zonder gekozen tags alleen de importtag", async () => {
      const { tag } = await importWithTags();
      expect(tagsOf(2)).toEqual([tag]);
    });

    it("telt alleen tags die nog niet bestonden als nieuw", async () => {
      expect(await importWithTags()).toMatchObject({ issues: 3, newTags: 1 });
    });

    it("herhaalt het tagveld niet in de beschrijving", async () => {
      await importWithTags();
      expect(descriptionOf(1)).toBe(
        "<h3>info</h3><p>a &lt; b<br />regel 2</p>",
      );
    });
  });

  describe("ongeldige invoer", () => {
    const withTagField = settings({
      categoryField: "soort",
      tagField: "soort",
    });

    // Elke ongeldige invoer geeft status 400 met een eigen melding.
    it.each([
      {
        case: "geen FeatureCollection",
        overrides: { geojson: { type: "Feature" } },
        message: "geen GeoJSON FeatureCollection",
      },
      {
        case: "een lege standaardtitel",
        overrides: { settings: settings({ title: " " }) },
        message: "Standaardtitel is verplicht",
      },
      {
        case: "een standaardbeschrijving die geen tekst is",
        overrides: { settings: settings({ description: 3 as never }) },
        message: "Standaardbeschrijving moet tekst zijn",
      },
      {
        case: "een onbekend titelveld",
        overrides: { settings: settings({ titleField: "onbekend" }) },
        message: 'Gegevensveld "onbekend" bestaat niet',
      },
      {
        case: "een onbekend beschrijvingsveld",
        overrides: { settings: settings({ fields: ["onbekend"] }) },
        message: "Kies alleen gegevensvelden",
      },
      {
        case: "categoriekoppelingen als lijst",
        overrides: { mappings: [] },
        message: "Koppel minstens één waarde",
      },
      {
        case: "geen categoriekoppelingen",
        overrides: { mappings: {} },
        message: "Koppel minstens één waarde",
      },
      {
        case: "een koppeling voor een waarde die niet voorkomt",
        overrides: { mappings: { Fiets: { category_id: ROUTES_CATEGORY_ID } } },
        message: 'Waarde "Fiets" komt niet voor',
      },
      {
        case: "een onbekende categorie",
        overrides: { mappings: { Route: { category_id: 99 } } },
        message: 'Categorie voor "Route" bestaat niet',
      },
      {
        case: "een nieuwe categorie met een kleur buiten het palet",
        overrides: { mappings: { Route: { name: "X", color: "#123456" } } },
        message: "heeft een naam en een toegestane kleur nodig",
      },
      {
        case: "een nieuwe categorie met een bestaande naam",
        overrides: {
          mappings: { Route: { name: "routes", color: "#FFD503" } },
        },
        message: 'Categorie "routes" bestaat al',
      },
      {
        case: "een koppeling zonder categorie",
        overrides: { mappings: { Route: {} } },
        message: 'Ongeldige categorie voor "Route"',
      },
      {
        case: "een onbekend tagveld",
        overrides: { settings: settings({ tagField: "onbekend" }) },
        message: 'Gegevensveld "onbekend" bestaat niet',
      },
      {
        case: "tagkoppelingen als lijst",
        overrides: { settings: withTagField, tagMappings: ["x"] },
        message: "Ongeldige tagkoppeling",
      },
      {
        case: "tags voor een waarde die niet in het tagveld voorkomt",
        overrides: { settings: withTagField, tagMappings: { Fiets: ["x"] } },
        message: 'Waarde "Fiets" komt niet voor in het tagveld',
      },
      {
        case: "tags die geen lijst zijn",
        overrides: { settings: withTagField, tagMappings: { Route: "x" } },
        message: 'Ongeldige tags voor "Route"',
      },
      {
        case: "een tag zonder letters of cijfers",
        overrides: { settings: withTagField, tagMappings: { Route: ["---"] } },
        message: 'Ongeldige tag "---"',
      },
      {
        // Een onderwerp heeft hoogstens 10 tags, waarvan één de importtag is.
        case: "meer dan 9 tags voor één waarde",
        overrides: {
          settings: withTagField,
          tagMappings: {
            Route: Array.from({ length: 10 }, (_, i) => `tag-${i}`),
          },
        },
        message: '"Route" heeft meer dan 9 tags',
      },
    ])(
      "weigert $case zonder iets op te slaan",
      async ({ overrides, message }) => {
        await expect(importRequest(overrides)).rejects.toMatchObject({
          statusCode: 400,
          message: expect.stringContaining(message),
        });
        expect(issueCount()).toBe(0);
        expect(categoryCount()).toBe(SEEDED_CATEGORY_COUNT);
      },
    );

    it("noemt het object met coördinaten die geen WGS84 zijn", async () => {
      const invalid = collection();
      invalid.features[0]!.geometry = { type: "Point", coordinates: [999, 0] };
      await expect(importRequest({ geojson: invalid })).rejects.toMatchObject({
        message: expect.stringContaining(
          "Object 1: coördinaten zijn geen WGS84",
        ),
      });
    });

    it("weigert een bestand zonder objecten om te importeren", async () => {
      // Een lege GeometryCollection levert geen enkel onderwerp op.
      const empty = featureCollection({
        type: "Feature",
        properties: {},
        geometry: { type: "GeometryCollection", geometries: [] },
      });
      await expect(
        importRequest({
          geojson: empty,
          settings: settings(),
          mappings: { "": { category_id: ROUTES_CATEGORY_ID } },
        }),
      ).rejects.toMatchObject({
        message: "Er zijn geen objecten om te importeren",
      });
    });

    it("weigert afbeeldingen op internet die niet eerst zijn gedownload", async () => {
      const remote = collection();
      remote.features[0]!.properties!.html =
        '<img src="https://img.test/a.png">';
      await expect(
        importRequest({ geojson: remote, settings: htmlSettings() }),
      ).rejects.toMatchObject({
        message: expect.stringContaining(
          "afbeeldingen die niet zijn gedownload",
        ),
      });
    });
  });

  describe("opgeslagen afbeeldingen in de import", () => {
    /** Importeert met een opgeslagen afbeelding in de eerste twee objecten. */
    async function importWithStoredImage() {
      const ref = await storeImportImage(await png());
      const geojson = collection();
      geojson.features[0]!.properties!.html = `<img src="${ref}">`;
      geojson.features[1]!.properties!.html = `<img src="${ref}">`;
      return importRequest({ geojson, settings: htmlSettings() });
    }

    it("telt de afbeeldingen per onderwerp, ook bij een gedeelde multi-geometrie", async () => {
      // Object 2 is een MultiLineString: twee onderwerpen met dezelfde afbeelding.
      expect(await importWithStoredImage()).toMatchObject({
        issuesWithImage: 3,
        images: 3,
        removedImages: 0,
      });
    });

    it("slaat de afbeelding één keer op en zet het adres in elke beschrijving", async () => {
      await importWithStoredImage();
      for (const issueId of [1, 2, 3]) {
        expect(descriptionOf(issueId)).toMatch(STORED_IMAGE_TAG);
      }
      expect(db.prepare("SELECT mime_type FROM images").all()).toEqual([
        { mime_type: "image/jpeg" },
      ]);
    });

    it("verwijdert de opgeslagen afbeeldingen na de import", async () => {
      await importWithStoredImage();
      expect(readdirSync(directory)).toEqual([]);
    });

    it("weigert een verwijzing naar een verlopen afbeelding zonder iets op te slaan", async () => {
      const geojson = collection();
      geojson.features[0]!.properties!.html = `<img src="import-image:${MISSING_IMAGE_ID}">`;
      await expect(
        importRequest({ geojson, settings: htmlSettings() }),
      ).rejects.toMatchObject({
        statusCode: 400,
        message: expect.stringContaining("verlopen"),
      });
      expect(issueCount()).toBe(0);
    });
  });

  describe("afbeeldingsroute", () => {
    it("downloadt een afbeelding van een URL en geeft een verwijzing terug", async () => {
      const bytes = await png();
      stubFetch(() => imageResponse("image/png", bytes));
      h.input.body = { url: " https://img.test/a.png " };
      await expect(imageRoute(h.event)).resolves.toEqual({
        ref: expect.stringMatching(/^import-image:/),
      });
    });

    it("geeft 422 bij een URL die niet gedownload kan worden", async () => {
      h.input.body = { url: "ftp://img.test/a.png" };
      await expect(imageRoute(h.event)).rejects.toMatchObject({
        statusCode: 422,
      });
    });

    it("geeft 400 zonder URL", async () => {
      h.input.body = {};
      await expect(imageRoute(h.event)).rejects.toMatchObject({
        statusCode: 400,
      });
    });

    describe("upload van een afbeelding uit een KMZ-archief", () => {
      beforeEach(() => {
        // Afbeeldingen uit een KMZ-archief komen als losse bytes binnen.
        h.input.headers["content-type"] = "image/png";
      });

      it("slaat de bytes op en geeft een verwijzing terug", async () => {
        rawBody = await png();
        await expect(imageRoute(h.event)).resolves.toEqual({
          ref: expect.stringMatching(/^import-image:/),
        });
      });

      it.each([
        {
          case: "tekst",
          body: Buffer.from("tekst"),
          message: "geen leesbare afbeelding",
        },
        {
          case: "een lege upload",
          body: Buffer.alloc(0),
          message: "Lege afbeelding",
        },
        {
          case: "meer dan 50 MB",
          body: Buffer.alloc(MAX_IMAGE_BYTES + 1),
          message: "groter dan 50 MB",
        },
      ])("geeft 422 bij $case", async ({ body, message }) => {
        rawBody = body;
        await expect(imageRoute(h.event)).rejects.toMatchObject({
          statusCode: 422,
          message: expect.stringContaining(message),
        });
      });
    });
  });
});
