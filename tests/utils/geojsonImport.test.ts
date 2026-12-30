// GeoJSON verwerken: velden, categoriewaarden, beschrijving en onderwerpen uit
// een FeatureCollection.
import { describe, expect, it } from "vitest";
import {
  buildImportDescription,
  buildImportIssues,
  findRemoteImageUrls,
  listCategoryValues,
  listImportFields,
  parseFeatureCollection,
  replaceImageSources,
} from "../../shared/utils/geojsonImport";
import {
  settings,
  collection,
  point,
  featureCollection,
} from "../helpers/importData";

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
