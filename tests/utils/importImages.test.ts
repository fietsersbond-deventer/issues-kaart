// Afbeeldingen voor de import ophalen, verkleinen en tijdelijk bewaren
// (downloadImage en importImages).
// Echt: sharp en een tijdelijke map. Nep: fetch en dns.lookup.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
import {
  downloadImage,
  MAX_IMAGE_BYTES,
} from "../../server/utils/downloadImage";
import {
  findImportImageIds,
  importImageExists,
  removeImportImages,
  setImportImageDirectory,
  storeImportImage,
} from "../../server/utils/importImages";
import {
  MISSING_IMAGE_ID,
  MAX_IMAGE_DIMENSION,
  png,
  imageResponse,
  stubFetch,
  fakeLookup,
} from "../helpers/importData";

vi.mock("node:dns/promises", () => ({
  lookup: (host: string) => fakeLookup(host),
}));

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
