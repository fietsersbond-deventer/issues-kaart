// Kaartbestanden (GeoJSON, KML, KMZ) lezen in de browser.
// Mocks: DOMParser is die van jsdom, omdat deze tests in Node draaien.
import { JSDOM } from "jsdom";
import { zipSync, strToU8 } from "fflate";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  listCategoryValues,
  listImportFields,
} from "../../shared/utils/geojsonImport";
import { collection } from "../helpers/importData";
import { readImportFile } from "../../app/utils/readImportFile";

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
