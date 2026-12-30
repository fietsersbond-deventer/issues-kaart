// Tests voor het importeren van kaartbestanden (GeoJSON, KML, KMZ) als
// onderwerpen, van het lezen in de browser tot het opslaan op de server:
// - shared/utils/geojsonImport.ts: velden, categoriewaarden, beschrijving en
//   onderwerpen uit een FeatureCollection;
// - shared/utils/categoryColors.ts: toegestane categoriekleuren;
// - app/utils/readImportFile.ts: bestanden lezen in de browser;
// - server/utils/downloadImage.ts en importImages.ts: afbeeldingen ophalen,
//   verkleinen en tijdelijk bewaren;
// - de routes /api/admin/import en /api/admin/import/image.
//
// Echt zijn: de importcode, sharp, fflate, een gemigreerde SQLite-database in
// het geheugen en een tijdelijke map voor afbeeldingen.
// Nep zijn:
// - getDb: geeft de testdatabase, met de gebruikers uit tests/helpers/server
//   en twee categorieën: 1 "Routes" en 2 "Parking";
// - de H3-functies (readBody, getHeader, readRawBody) via routeHarness;
// - fetch: geeft per test een vaste afbeelding of foutstatus terug;
// - DOMParser: die van jsdom, omdat deze tests in Node draaien.
import type { DatabaseSync } from "node:sqlite";
import type { Feature, FeatureCollection, GeoJsonProperties } from "geojson";
import { JSDOM } from "jsdom";
import { zipSync, strToU8 } from "fflate";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  admin,
  member,
  migratedDatabase,
  routeHarness,
  seed,
} from "./helpers/server";
import { getEmitter } from "../server/utils/getEmitter";
import {
  mkdtempSync,
  rmSync,
  utimesSync,
  writeFileSync,
  existsSync,
  readdirSync,
  readFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { downloadImage, MAX_IMAGE_BYTES } from "../server/utils/downloadImage";
import {
  findImportImageIds,
  importImageExists,
  removeImportImages,
  setImportImageDirectory,
  storeImportImage,
} from "../server/utils/importImages";
import {
  buildImportDescription,
  buildImportIssues,
  findRemoteImageUrls,
  listCategoryValues,
  listImportFields,
  parseFeatureCollection,
  replaceImageSources,
} from "../shared/utils/geojsonImport";
import { readImportFile } from "../app/utils/readImportFile";
import {
  CATEGORY_COLORS,
  defaultCategoryColor,
  nearestCategoryColor,
  toCategoryColor,
} from "../shared/utils/categoryColors";
import type { ImportSettings } from "../shared/types/GeojsonImport";

let db: DatabaseSync;
vi.mock("../server/utils/db", () => ({ getDb: () => db }));

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

/** Aantal categorieën dat `seed` aanmaakt: 1 "Routes" en 2 "Parking". */
const SEEDED_CATEGORY_COUNT = 2;
const ROUTES_CATEGORY_ID = 1;
const PARKING_CATEGORY_ID = 2;

/** Een beschrijving met alleen het adres van een opgeslagen afbeelding. */
const STORED_IMAGE_TAG = /^<img src="\/api\/images\/[0-9a-f]{64}" \/>$/;

/** Een geldig gevormde id van een afbeelding die niet (meer) bestaat. */
const MISSING_IMAGE_ID = "00000000-0000-0000-0000-000000000000";

/** Opgeslagen afbeeldingen worden verkleind tot hoogstens zoveel pixels. */
const MAX_IMAGE_DIMENSION = 1000;

const settings = (overrides: Partial<ImportSettings> = {}): ImportSettings => ({
  title: "Knelpunt",
  description: "Bron: test",
  fields: [],
  ...overrides,
});

/**
 * Drie objecten:
 * 1. "Brug", een punt met hoogte (3e coördinaat) en tekst met `<` en een regeleinde;
 * 2. een MultiLineString van twee lijnen zonder naam (soort "Route");
 * 3. een object zonder geometrie, dat nooit wordt geïmporteerd.
 */
const collection = (): FeatureCollection => ({
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      properties: { naam: "Brug", soort: "Oversteek", info: "a < b\nregel 2" },
      geometry: { type: "Point", coordinates: [6.1, 52.2, 3] },
    },
    {
      type: "Feature",
      properties: { naam: "", soort: "Route", info: "" },
      geometry: {
        type: "MultiLineString",
        coordinates: [
          [
            [6, 52],
            [6.1, 52.1],
          ],
          [
            [6.2, 52.2],
            [6.3, 52.3],
          ],
        ],
      },
    },
    {
      type: "Feature",
      properties: { soort: "Oversteek" },
      geometry: null as never,
    },
  ],
});

/** Een punt in Deventer met deze gegevensvelden. */
function point(properties: GeoJsonProperties): Feature {
  return {
    type: "Feature",
    properties,
    geometry: { type: "Point", coordinates: [6, 52] },
  };
}

function featureCollection(...features: Feature[]): FeatureCollection {
  return { type: "FeatureCollection", features };
}

/** Een half doorzichtige rode PNG van deze afmetingen. */
const png = (width = 10, height = 10) =>
  sharp({
    create: { width, height, channels: 4, background: "#ff000080" },
  })
    .png()
    .toBuffer();

/** Een HTTP-antwoord met dit inhoudstype; een getal geeft zoveel nulbytes. */
function imageResponse(
  type = "image/png",
  bytes: number | Uint8Array = 3,
  status = 200,
) {
  const body = typeof bytes === "number" ? new Uint8Array(bytes) : bytes;
  return new Response(body as BodyInit, {
    status,
    headers: { "content-type": type },
  });
}

function stubFetch(response: () => Response | Promise<Response>) {
  const fetchMock = vi.fn(async (_url: URL) => response());
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

// Hostnamen krijgen een openbaar adres, behalve intern.test. Een IP-adres
// blijft zichzelf, zoals bij de echte lookup.
vi.mock("node:dns/promises", () => ({
  lookup: async (host: string) => [
    {
      address:
        host === "intern.test"
          ? "10.0.0.5"
          : host.endsWith(".test")
            ? "93.184.215.14"
            : host,
    },
  ],
}));

// ---------------------------------------------------------------------------
// Tests: GeoJSON verwerken
// ---------------------------------------------------------------------------

describe("parseFeatureCollection: de vorm van het bestand", () => {
  it("weigert een bestand dat geen FeatureCollection is", () => {
    expect(() => parseFeatureCollection({ type: "Feature" })).toThrow(
      "geen GeoJSON FeatureCollection",
    );
  });

  it("noemt het object dat geen Feature is", () => {
    expect(() =>
      parseFeatureCollection({ type: "FeatureCollection", features: [{}] }),
    ).toThrow("Object 1 is geen GeoJSON Feature");
  });

  it("weigert gegevensvelden die geen object zijn", () => {
    expect(() =>
      parseFeatureCollection({
        type: "FeatureCollection",
        features: [{ type: "Feature", properties: [1], geometry: null }],
      }),
    ).toThrow("ongeldige gegevensvelden");
  });

  it("accepteert een geldige FeatureCollection met al haar objecten", () => {
    expect(parseFeatureCollection(collection()).features).toHaveLength(3);
  });
});

describe("listImportFields: de velden om uit te kiezen", () => {
  it("noemt elk veld met de eerste niet-lege waarde als voorbeeld", () => {
    expect(listImportFields(collection())).toEqual([
      { name: "naam", sample: "Brug" },
      { name: "soort", sample: "Oversteek" },
      { name: "info", sample: "a < b\nregel 2" },
    ]);
  });

  it("laat stijlvelden zoals kleuren en iconen weg", () => {
    const styled = featureCollection(
      point({
        naam: "Brug",
        "marker-color": "#ff0000",
        "icon-scale": 1,
        stroke: "#00ff00",
        fill: "#00ff00",
        "fill-opacity": 0.5,
      }),
    );
    expect(listImportFields(styled).map(({ name }) => name)).toEqual(["naam"]);
  });
});

describe("listCategoryValues: de waarden van het categorieveld", () => {
  it("telt per waarde alleen de objecten met geometrie", () => {
    // Object 3 ("Oversteek") heeft geen geometrie en telt niet mee.
    expect(listCategoryValues(collection(), "soort")).toEqual([
      { value: "Oversteek", count: 1 },
      { value: "Route", count: 1 },
    ]);
  });

  it("geeft zonder categorieveld één lege waarde voor alle objecten", () => {
    expect(listCategoryValues(collection(), undefined)).toEqual([
      { value: "", count: 2 },
    ]);
  });

  it("geeft per waarde de kleur die in het bestand het vaakst voorkomt", () => {
    const styled = featureCollection(
      point({ soort: "Oversteek", stroke: "#00ff00" }),
      point({ soort: "Oversteek", fill: "#00FF00" }),
      point({ soort: "Oversteek", "icon-color": "red" }),
    );
    expect(listCategoryValues(styled, "soort")).toEqual([
      { value: "Oversteek", count: 3, color: "#00ff00" },
    ]);
  });

  it("kiest bij een gelijke stand de alfabetisch eerste kleur", () => {
    const styled = featureCollection(
      point({ soort: "Oversteek", "icon-color": "#ff0000" }),
      point({ soort: "Oversteek", stroke: "#00ff00" }),
    );
    expect(listCategoryValues(styled, "soort")[0]!.color).toBe("#00ff00");
  });

  it("slaat een kleurveld zonder geldige kleur over en gebruikt het volgende", () => {
    const styled = featureCollection(
      point({
        soort: "Oversteek",
        "marker-color": "geen kleur",
        "icon-color": "red",
      }),
    );
    expect(listCategoryValues(styled, "soort")[0]!.color).toBe("#ff0000");
  });
});

describe("buildImportDescription: de beschrijving van een onderwerp", () => {
  it("neemt het HTML-veld ongewijzigd over, zonder het als gewoon veld te herhalen", () => {
    const html = buildImportDescription(
      { html: "<b>vet</b>" },
      settings({ htmlField: "html", fields: ["html"] }),
    );
    expect(html).toBe("<b>vet</b>");
  });

  it("toont een gekozen veld als kop met geëscapete tekst en <br> voor regeleinden", () => {
    const html = buildImportDescription(
      { info: "a < b\nregel 2", n: 3 },
      settings({ fields: ["info", "n"] }),
    );
    expect(html).toBe(
      "<h3>info</h3><p>a &lt; b<br>regel 2</p><h3>n</h3><p>3</p>",
    );
  });

  it("slaat lege velden over", () => {
    const html = buildImportDescription(
      { leeg: "", n: 3 },
      settings({ fields: ["leeg", "n"] }),
    );
    expect(html).toBe("<h3>n</h3><p>3</p>");
  });

  it("voegt de standaardbeschrijving niet toe aan een object met eigen inhoud", () => {
    const html = buildImportDescription(
      { n: 3 },
      settings({ description: "Bron: test", fields: ["n"] }),
    );
    expect(html).not.toContain("Bron: test");
  });

  it("gebruikt de standaardbeschrijving voor een object zonder inhoud", () => {
    const html = buildImportDescription(
      { info: "", html: "" },
      settings({ description: "a\nb", htmlField: "html", fields: ["info"] }),
    );
    expect(html).toBe("<p>a<br>b</p>");
  });

  it.each([
    { case: "alleen witruimte is", description: " " },
    { case: "ontbreekt", description: undefined },
  ])(
    "laat de beschrijving leeg als de standaardbeschrijving $case",
    ({ description }) => {
      const html = buildImportDescription(
        { info: "" },
        settings({ description, fields: ["info"] }),
      );
      expect(html).toBe("");
    },
  );
});

describe("buildImportIssues: objecten omzetten naar onderwerpen", () => {
  const bothMapped = {
    Oversteek: { category_id: 1 },
    Route: { category_id: 2 },
  };

  function issuesFrom(mappings: Record<string, { category_id: number }>) {
    return buildImportIssues(
      collection(),
      settings({ titleField: "naam", categoryField: "soort" }),
      mappings,
    );
  }

  it("maakt van elk deel van een multi-geometrie een apart onderwerp en slaat objecten zonder geometrie over", () => {
    expect(
      issuesFrom(bothMapped).map(({ geometry, categoryValue }) => [
        geometry.type,
        categoryValue,
      ]),
    ).toEqual([
      ["Point", "Oversteek"],
      ["LineString", "Route"],
      ["LineString", "Route"],
    ]);
  });

  it("gebruikt de standaardtitel als het titelveld leeg is", () => {
    expect(issuesFrom(bothMapped).map(({ title }) => title)).toEqual([
      "Brug",
      "Knelpunt",
      "Knelpunt",
    ]);
  });

  it("laat de hoogte weg uit de coördinaten", () => {
    expect(issuesFrom(bothMapped)[0]!.geometry.coordinates).toEqual([
      6.1, 52.2,
    ]);
  });

  it("slaat objecten over waarvan de categoriewaarde niet gekoppeld is", () => {
    const issues = issuesFrom({ Route: { category_id: 2 } });
    expect(issues.map(({ categoryValue }) => categoryValue)).toEqual([
      "Route",
      "Route",
    ]);
  });

  it("noemt het object met coördinaten die geen WGS84 zijn", () => {
    const invalid = collection();
    // Rijksdriehoekcoördinaten van Amersfoort in plaats van graden.
    invalid.features[1]!.geometry = {
      type: "Point",
      coordinates: [155000, 463000],
    };
    expect(() =>
      buildImportIssues(invalid, settings(), { "": { category_id: 1 } }),
    ).toThrow("Object 2: coördinaten zijn geen WGS84");
  });

  it("noemt het object met een ongeldige geometrie", () => {
    const invalid = collection();
    // Een vlak heeft minstens vier punten nodig.
    invalid.features[1]!.geometry = {
      type: "Polygon",
      coordinates: [
        [
          [6, 52],
          [6.1, 52],
          [6, 52],
        ],
      ],
    };
    expect(() =>
      buildImportIssues(invalid, settings(), { "": { category_id: 1 } }),
    ).toThrow("Object 2: ongeldige geometrie");
  });
});

describe("categoriekleuren", () => {
  // Alleen kleuren uit het palet zijn toegestaan; een volledig ondoorzichtig
  // alfakanaal (FF) mag, net als kleine letters.
  it.each([
    { input: "#ffd503", expected: "#FFD503" },
    { input: "#FFD503FF", expected: "#FFD503" },
    { input: "#FFD50380", expected: null },
    { input: "#123456", expected: null },
    { input: undefined, expected: null },
  ])("toCategoryColor($input) geeft $expected", ({ input, expected }) => {
    expect(toCategoryColor(input)).toBe(expected);
  });

  it("geeft opeenvolgende nieuwe categorieën verschillende paletkleuren", () => {
    const defaults = [0, 1, 2].map(defaultCategoryColor);
    expect(new Set(defaults).size).toBe(3);
    for (const color of defaults) {
      expect(CATEGORY_COLORS).toContain(color);
    }
  });

  it("laat een kleur die al in het palet staat ongewijzigd", () => {
    for (const color of CATEGORY_COLORS) {
      expect(nearestCategoryColor(color)).toBe(color);
    }
  });

  // Kleuren van Google My Maps gaan naar de paletkleur die er het meest op lijkt.
  it.each([
    { name: "rood", fileColor: "#ff0000", paletteColor: "#E31E1E" },
    { name: "lichtblauw", fileColor: "#0288d1", paletteColor: "#0077B6" },
    { name: "geel", fileColor: "#ffea00", paletteColor: "#FFD503" },
    { name: "grijs", fileColor: "#757575", paletteColor: "#6C757D" },
  ])(
    "kiest voor $name ($fileColor) de paletkleur $paletteColor",
    ({ fileColor, paletteColor }) => {
      expect(nearestCategoryColor(fileColor)).toBe(paletteColor);
    },
  );
});

describe("afbeeldingen in de beschrijving", () => {
  it("vindt alleen afbeeldingen op internet en decodeert &amp; in de URL", () => {
    const html =
      '<p>x</p><img src="https://a.test/1.png?x=1&amp;y=2"><img src=\'data:image/png;base64,AA\'><img src="https://a.test/2.png">';
    expect(findRemoteImageUrls(html)).toEqual([
      "https://a.test/1.png?x=1&y=2",
      "https://a.test/2.png",
    ]);
  });

  it("vervangt de bron van een afbeelding met behoud van aanhalingstekens", () => {
    const html = '<img src="https://a.test/1.png?x=1&amp;y=2">';
    const replacements = new Map([
      ["https://a.test/1.png?x=1&y=2", "data:image/png;base64,BB"],
    ]);
    expect(replaceImageSources(html, replacements)).toBe(
      '<img src="data:image/png;base64,BB">',
    );
  });

  it("verwijdert een afbeelding waarvan de vervanging null is", () => {
    const html = '<p>x</p><img src="https://a.test/2.png">';
    const replacements = new Map([["https://a.test/2.png", null]]);
    expect(replaceImageSources(html, replacements)).toBe("<p>x</p>");
  });

  it("laat afbeeldingen zonder vervanging staan", () => {
    const html = "<img src='data:image/png;base64,AA'>";
    expect(replaceImageSources(html, new Map())).toBe(html);
  });
});

// ---------------------------------------------------------------------------
// Tests: bestanden lezen in de browser
// ---------------------------------------------------------------------------

describe("readImportFile: bestanden lezen in de browser", () => {
  beforeEach(() => {
    vi.stubGlobal("DOMParser", new JSDOM().window.DOMParser);
  });
  afterEach(() => vi.unstubAllGlobals());

  /**
   * KML met in map "Knelpunten" één placemark met stijl, beschrijving,
   * ExtendedData en twee mediakoppelingen, en één placemark zonder geometrie.
   */
  const kml = (description = "") => `<?xml version="1.0"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document>
  <Style id="s"><IconStyle><color>ff0000ff</color></IconStyle></Style>
  <Folder><name>Knelpunten</name>
    <Placemark><name>Kruising</name><styleUrl>#s</styleUrl>
      <description><![CDATA[${description}]]></description>
      <ExtendedData>
        <Data name="Urgentie"><value>Hoog</value></Data>
        <Data name="gx_media_links"><value>https://img.test/a.jpg https://img.test/b.jpg</value></Data>
      </ExtendedData>
      <Point><coordinates>6.1,52.2,0</coordinates></Point>
    </Placemark>
    <Placemark><name>Zonder geometrie</name></Placemark>
  </Folder>
</Document></kml>`;

  function kmlFile(description = "") {
    return new File([kml(description)], "kaart.kml");
  }

  /** Een KMZ-archief met de KML en deze extra bestanden. */
  function kmzFile(description: string, files: Record<string, Uint8Array>) {
    const archive = zipSync({ "doc.kml": strToU8(kml(description)), ...files });
    return new File([archive], "kaart.kmz");
  }

  /**
   * Een KMZ-export van Google My Maps: geen <color>, de kleur staat in de
   * stijlnaam ("icon-1899-FF5252") en het icoon is een bestand in het archief.
   * "-nodesc" is hetzelfde icoon voor punten zonder tekst. Stijl "icon-ci-2"
   * heeft een eigen icoon op internet.
   */
  function myMapsExport() {
    const style = (id: string, href: string) =>
      `<Style id="${id}-normal"><IconStyle><Icon><href>${href}</href></Icon></IconStyle></Style>` +
      `<StyleMap id="${id}"><Pair><key>normal</key><styleUrl>#${id}-normal</styleUrl></Pair></StyleMap>`;
    const placemark = (name: string, id: string) =>
      `<Placemark><name>${name}</name><styleUrl>#${id}</styleUrl><Point><coordinates>6,52</coordinates></Point></Placemark>`;
    const doc = `<kml xmlns="http://www.opengis.net/kml/2.2"><Document>
      ${style("icon-1899-FF5252", "images/icon-6.png")}
      ${style("icon-1899-FF5252-nodesc", "images/icon-6.png")}
      ${style("icon-ci-2", "https://img.test/eigen.png")}
      ${placemark("A", "icon-1899-FF5252")}${placemark("B", "icon-1899-FF5252-nodesc")}${placemark("C", "icon-ci-2")}
    </Document></kml>`;
    const archive = zipSync({
      "doc.kml": strToU8(doc),
      "images/icon-6.png": new Uint8Array([6]),
    });
    return new File([archive], "mymaps.kmz");
  }

  describe("KML", () => {
    it("houdt van een placemark de inhoud, de map, de stijlnaam en de kleur over", async () => {
      const { collection } = await readImportFile(kmlFile("Tekst"));
      expect(collection.features[0]!.properties).toEqual({
        name: "Kruising",
        folder: "Knelpunten",
        Urgentie: "Hoog",
        // KML-kleuren zijn aabbggrr; ff0000ff is ondoorzichtig rood.
        "icon-color": "#ff0000",
        icoon: "s",
        description:
          'Tekst<img src="https://img.test/a.jpg"><img src="https://img.test/b.jpg">',
      });
    });

    it("voegt alleen mediakoppelingen toe die nog niet in de beschrijving staan", async () => {
      const { collection } = await readImportFile(
        kmlFile('<img src="https://img.test/a.jpg">Tekst'),
      );
      expect(collection.features[0]!.properties!.description).toBe(
        '<img src="https://img.test/a.jpg">Tekst<img src="https://img.test/b.jpg">',
      );
    });

    it("slaat placemarks zonder geometrie over", async () => {
      const { collection } = await readImportFile(kmlFile());
      expect(collection.features.map((f) => f.properties!.name)).toEqual([
        "Kruising",
      ]);
    });

    it("geeft voor een KML-bestand geen losse afbeeldingen terug", async () => {
      const { images } = await readImportFile(kmlFile());
      expect(images.size).toBe(0);
    });
  });

  describe("KMZ", () => {
    it("verwijst naar een afbeelding uit het archief met kmz-file:", async () => {
      const file = kmzFile('<img src="files/foto.png">', {
        "files/foto.png": new Uint8Array([1, 2, 3]),
      });
      const { collection } = await readImportFile(file);
      expect(collection.features[0]!.properties!.description).toContain(
        '<img src="kmz-file:files/foto.png">',
      );
    });

    it("laat een verwijzing naar een bestand dat niet in het archief zit staan", async () => {
      const { collection } = await readImportFile(
        kmzFile('<img src="files/geen.png">', {}),
      );
      expect(collection.features[0]!.properties!.description).toContain(
        '<img src="files/geen.png">',
      );
    });

    it("geeft de afbeeldingen uit het archief als bytes met hun type terug", async () => {
      const file = kmzFile('<img src="files/foto.png">', {
        "files/foto.png": new Uint8Array([1, 2, 3]),
      });
      const { images } = await readImportFile(file);
      expect(images).toEqual(
        new Map([
          [
            "kmz-file:files/foto.png",
            { bytes: new Uint8Array([1, 2, 3]), type: "image/png" },
          ],
        ]),
      );
    });
  });

  describe("Google My Maps", () => {
    it("biedt naast de naam het veld icoon aan, zonder stijlvelden", async () => {
      const { collection } = await readImportFile(myMapsExport());
      expect(listImportFields(collection).map(({ name }) => name)).toEqual([
        "name",
        "icoon",
      ]);
    });

    it("voegt stijlvarianten samen tot één waarde met kleur uit de stijlnaam en icoon", async () => {
      const { collection } = await readImportFile(myMapsExport());
      expect(listCategoryValues(collection, "icoon")).toEqual([
        {
          value: "icon-1899-FF5252",
          count: 2,
          color: "#ff5252",
          icon: "kmz-file:images/icon-6.png",
        },
        { value: "icon-ci-2", count: 1, icon: "https://img.test/eigen.png" },
      ]);
    });

    it("geeft het icoon uit het archief als afbeelding terug", async () => {
      const { images } = await readImportFile(myMapsExport());
      expect(images.get("kmz-file:images/icon-6.png")).toEqual({
        bytes: new Uint8Array([6]),
        type: "image/png",
      });
    });
  });

  describe("GeoJSON en foutmeldingen", () => {
    it("leest een GeoJSON-bestand", async () => {
      const geojson = new File([JSON.stringify(collection())], "data.geojson");
      expect((await readImportFile(geojson)).collection.features).toHaveLength(
        3,
      );
    });

    /** Een GeoJSON-bestand dat zich voordoet als 26 MB groot. */
    function largeFile() {
      const file = new File(["x"], "data.geojson");
      Object.defineProperty(file, "size", { value: 26 * 1024 * 1024 });
      return file;
    }

    // Elk onbruikbaar bestand geeft een eigen, begrijpelijke foutmelding.
    it.each([
      {
        case: "een ander bestandstype",
        file: () => new File(["x"], "data.csv"),
        message: "Kies een .geojson-",
      },
      {
        case: "ongeldige JSON",
        file: () => new File(["{"], "data.json"),
        message: "geen geldige JSON",
      },
      {
        case: "ongeldige KML",
        file: () => new File(["<kml"], "data.kml"),
        message: "KML-bestand is ongeldig",
      },
      {
        case: "een KMZ die geen zip is",
        file: () => new File(["no zip"], "data.kmz"),
        message: "geen geldig zip-archief",
      },
      {
        case: "een KMZ zonder KML",
        file: () => new File([zipSync({ "a.txt": strToU8("x") })], "data.kmz"),
        message: "bevat geen KML",
      },
      {
        case: "een bestand groter dan 25 MB",
        file: largeFile,
        message: "groter dan 25 MB",
      },
    ])("meldt $case", async ({ file, message }) => {
      await expect(readImportFile(file())).rejects.toThrow(message);
    });
  });
});

// ---------------------------------------------------------------------------
// Tests: afbeeldingen ophalen en bewaren op de server
// ---------------------------------------------------------------------------

describe("afbeeldingen ophalen en bewaren", () => {
  let directory: string;
  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "import-images-"));
    setImportImageDirectory(directory);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    rmSync(directory, { recursive: true, force: true });
  });

  describe("downloadImage", () => {
    it("geeft de bytes van een ondersteunde afbeelding terug", async () => {
      stubFetch(() => imageResponse("image/png; charset=x"));
      expect(await downloadImage("https://img.test/a.png")).toEqual(
        Buffer.from([0, 0, 0]),
      );
    });

    it("weigert een ongeldige URL", async () => {
      await expect(downloadImage("geen url")).rejects.toThrow("Ongeldige URL");
    });

    it("weigert andere protocollen dan http en https", async () => {
      await expect(downloadImage("file:///etc/passwd")).rejects.toThrow(
        "file: wordt niet ondersteund",
      );
    });

    // Een antwoord dat geen bruikbare afbeelding is, geeft een foutmelding.
    it.each([
      {
        case: "een HTTP-fout",
        response: () => imageResponse("image/png", 1, 404),
        message: "HTTP 404",
      },
      {
        case: "iets anders dan een afbeelding",
        response: () => imageResponse("text/html"),
        message: "Geen ondersteunde afbeelding (text/html)",
      },
      {
        case: "een afbeelding groter dan 50 MB",
        response: () => imageResponse("image/png", MAX_IMAGE_BYTES + 1),
        message: "groter dan 50 MB",
      },
    ])("weigert $case", async ({ response, message }) => {
      stubFetch(response);
      await expect(downloadImage("https://img.test/a")).rejects.toThrow(
        message,
      );
    });
  });

  describe("downloadImage: adressen en omvang", () => {
    it.each([
      "http://127.0.0.1:3000/a.png",
      "http://[::1]/a.png",
      "http://[::ffff:127.0.0.1]/a.png",
      "http://169.254.169.254/a.png",
      "https://intern.test/a.png",
    ])("weigert het interne adres %s", async (url) => {
      const fetchMock = stubFetch(() => imageResponse());
      await expect(downloadImage(url)).rejects.toThrow("intern adres");
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("volgt een doorverwijzing naar een openbaar adres", async () => {
      const fetchMock = stubFetch(() => imageResponse());
      fetchMock.mockResolvedValueOnce(
        new Response(null, { status: 302, headers: { location: "/b.png" } }),
      );
      expect(await downloadImage("https://img.test/a.png")).toHaveLength(3);
      expect(String(fetchMock.mock.lastCall![0])).toBe(
        "https://img.test/b.png",
      );
    });

    it("weigert een doorverwijzing naar een intern adres", async () => {
      const fetchMock = stubFetch(
        () =>
          new Response(null, {
            status: 302,
            headers: { location: "http://127.0.0.1:3000/" },
          }),
      );
      await expect(downloadImage("https://img.test/a.png")).rejects.toThrow(
        "intern adres",
      );
      expect(fetchMock).toHaveBeenCalledOnce();
    });

    it("stopt na te veel doorverwijzingen", async () => {
      stubFetch(
        () =>
          new Response(null, { status: 302, headers: { location: "/a.png" } }),
      );
      await expect(downloadImage("https://img.test/a.png")).rejects.toThrow(
        "Te veel doorverwijzingen",
      );
    });

    it("stopt met lezen zodra de grens bereikt is", async () => {
      const chunk = new Uint8Array(10 * 1024 * 1024);
      let chunks = 0;
      const endless = new ReadableStream({
        pull(controller) {
          chunks++;
          controller.enqueue(chunk);
        },
      });
      stubFetch(
        () =>
          new Response(endless, { headers: { "content-type": "image/png" } }),
      );
      await expect(downloadImage("https://img.test/a.png")).rejects.toThrow(
        "groter dan 50 MB",
      );
      expect(chunks).toBeLessThan(10);
    });
  });

  describe("storeImportImage", () => {
    it("kan zonder eigen map nog niets vinden of verwijderen", async () => {
      setImportImageDirectory(undefined);
      expect(importImageExists(MISSING_IMAGE_ID)).toBe(false);
      await expect(
        removeImportImages([MISSING_IMAGE_ID]),
      ).resolves.toBeUndefined();
    });

    it("bewaart gelijktijdige eerste afbeeldingen samen in één eigen tijdelijke map", async () => {
      setImportImageDirectory(undefined);
      const refs = await Promise.all([
        storeImportImage(await png()),
        storeImportImage(await png()),
      ]);
      const ids = refs.map((ref) => findImportImageIds(ref)[0]!);
      expect(ids.every((id) => importImageExists(id))).toBe(true);

      // De map heeft een unieke naam (mkdtemp); zoek hem op aan de eerste afbeelding.
      const folder = readdirSync(tmpdir())
        .filter((name) => name.startsWith("import-images-"))
        .map((name) => join(tmpdir(), name))
        .find((path) => existsSync(join(path, `${ids[0]}.jpg`)))!;
      expect(readdirSync(folder).sort()).toEqual(
        ids.map((id) => `${id}.jpg`).sort(),
      );
      rmSync(folder, { recursive: true, force: true });
    });

    it("geeft een verwijzing import-image:<uuid> terug", async () => {
      const ref = await storeImportImage(await png());
      expect(ref).toMatch(/^import-image:[0-9a-f-]{36}$/);
    });

    it(`verkleint tot hoogstens ${MAX_IMAGE_DIMENSION} px en slaat op als JPEG`, async () => {
      // 2000 × 500 wordt met dezelfde verhouding 1000 × 250.
      await storeImportImage(await png(2000, 500));
      const [file] = readdirSync(directory);
      const metadata = await sharp(
        readFileSync(join(directory, file!)),
      ).metadata();
      expect(metadata).toMatchObject({
        format: "jpeg",
        width: MAX_IMAGE_DIMENSION,
        height: 250,
      });
    });

    it("ruimt bij het opslaan verlopen bestanden op", async () => {
      // Een bestand uit 1970 is ouder dan de bewaartermijn van zes uur.
      const old = join(directory, "old.jpg");
      writeFileSync(old, "x");
      utimesSync(old, new Date(0), new Date(0));
      await storeImportImage(await png());
      expect(existsSync(old)).toBe(false);
    });

    it("laat bij het opslaan afbeeldingen staan die nog niet verlopen zijn", async () => {
      const first = findImportImageIds(await storeImportImage(await png()))[0]!;
      await storeImportImage(await png());
      expect(importImageExists(first)).toBe(true);
    });

    it("weigert bytes die geen afbeelding zijn", async () => {
      await expect(
        storeImportImage(Buffer.from("geen afbeelding")),
      ).rejects.toThrow("geen leesbare afbeelding");
    });
  });
});

// ---------------------------------------------------------------------------
// Tests: de importroutes
// ---------------------------------------------------------------------------

describe("importroutes", () => {
  let h: ReturnType<typeof routeHarness>;
  let importRoute: typeof import("../server/api/admin/import/index.post").default;
  let imageRoute: typeof import("../server/api/admin/import/image.post").default;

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
    importRoute = (await import("../server/api/admin/import/index.post"))
      .default;
    imageRoute = (await import("../server/api/admin/import/image.post"))
      .default;
  });
  afterEach(() => {
    getEmitter().off("issues:imported", recordImportEvent);
    db.close();
    vi.unstubAllGlobals();
    rmSync(directory, { recursive: true, force: true });
  });

  /**
   * Een importverzoek voor `collection()`: "Oversteek" naar de bestaande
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
