// Tests voor server/utils/streetView.ts: een gedeelde Google Maps Street
// View-link uitlezen, herleiden en omzetten naar een voorvertoning en een
// embed-URL zonder API-key.
//
// Alle functies zijn echt. Alleen `fetch` is nep: elke test geeft zelf de
// antwoorden op die Google zou sturen (een omleiding, een afbeelding, ...).
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildEmbedPbUrl,
  buildStreetViewThumbnailUrl,
  fetchThumbnailAsDataUrl,
  parseStreetViewUrl,
  resolveShareLink,
  type StreetViewParams,
} from "../../server/utils/streetView";

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

// Echte links. Het deel na @ is: breedtegraad, lengtegraad, hoogte ("a"),
// gezichtsveld ("y"), kijkrichting ("h") en kanteling ("t").

/** https://maps.app.goo.gl/jYt6L2FY9H88DzHK8: recht vooruit (kanteling 90). */
const STRAIGHT_AHEAD_URL =
  "https://www.google.com/maps/@52.1833412,6.0548965,10a,75y,49.61h,90t/data=!3m7!1e1!3m5!1sBjdrQCpk2ioh8cKo77VL8A!2e0!6shttps:%2F%2Fstreetviewpixels-pa.googleapis.com%2Fv1%2Fthumbnail%3Fcb_client%3Dmaps_sv.tactile%26w%3D900%26h%3D600%26pitch%3D0%26panoid%3DBjdrQCpk2ioh8cKo77VL8A%26yaw%3D49.60946!7i16384!8i8192!5m1!1e3?entry=tts";

/**
 * https://maps.app.goo.gl/v8HxSYuJbFW1oZuL9: omhoog kijken naar de
 * Martinitoren (kanteling 126,31). Google zet zelf pitch -36,31 in de
 * thumbnail-URL die in de link zit.
 */
const LOOKING_UP_URL =
  "https://www.google.com/maps/@53.2191646,6.5679676,9a,75y,19.01h,126.31t/data=!3m7!1e1!3m5!1s9vwV8LHYJEJOLuGMSzEyDw!2e0!6shttps:%2F%2Fstreetviewpixels-pa.googleapis.com%2Fv1%2Fthumbnail%3Fcb_client%3Dmaps_sv.tactile%26w%3D900%26h%3D600%26pitch%3D-36.311535975781155%26panoid%3D9vwV8LHYJEJOLuGMSzEyDw%26yaw%3D19.013505443528263!7i16384!8i8192";

/** https://maps.app.goo.gl/vFB6mGXeeYG2tm3K8: Amstelveen, onder NAP (-1a). */
const BELOW_SEA_LEVEL_URL =
  "https://www.google.nl/maps/search/Kostverlorenhof,+Amstelveen/@52.3147909,4.8758622,-1a,75y,94.46h,90t/data=!3m7!1e1!3m5!1sFgSAKb5Onb9AooQcSxfELQ!2e0!6shttps:%2F%2Fstreetviewpixels-pa.clients6.google.com%2Fv1%2Fthumbnail%3Fcb_client%3Dmaps_sv.tactile%26w%3D900%26h%3D600%26pitch%3D0%26panoid%3DFgSAKb5Onb9AooQcSxfELQ%26yaw%3D94.45926452528373!7i16384!8i8192";

const SHORT_LINK = "https://maps.app.goo.gl/jYt6L2FY9H88DzHK8";
const STREET_VIEW_TARGET =
  "https://www.google.com/maps/@52.1,6.05,10a,75y,49h,90t/data=!3m1!1e1";
const THUMBNAIL_URL =
  "https://streetviewpixels-pa.googleapis.com/v1/thumbnail?panoid=abc";

const straightAheadParams: StreetViewParams = {
  lat: 52.1833412,
  lng: 6.0548965,
  heading: 49.61,
  pitch: 0,
  fov: 75,
  panoId: "BjdrQCpk2ioh8cKo77VL8A",
};

// ---------------------------------------------------------------------------
// Nep-fetch en hulpfuncties
// ---------------------------------------------------------------------------

/** Een minimaal Response-object met alleen wat streetView.ts gebruikt. */
function fakeResponse({
  status = 200,
  headers = {},
  body = new ArrayBuffer(0),
}: {
  status?: number;
  headers?: Record<string, string>;
  body?: ArrayBuffer;
}) {
  const headerMap = new Map(Object.entries(headers));
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (name: string) => headerMap.get(name) ?? null },
    arrayBuffer: async () => body,
  };
}

/** Een 302-omleiding naar `location`. */
function redirectTo(location: string) {
  return fakeResponse({ status: 302, headers: { location } });
}

/** Vervang `fetch` door een nep die steeds hetzelfde antwoord geeft. */
function stubFetch(response?: ReturnType<typeof fakeResponse>) {
  const fetchMock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/** De waarde van een veld uit de `pb`-parameter van een embed-URL, bv. "4f". */
function pbField(url: string, field: string) {
  return new RegExp(`!${field}([^!]*)`).exec(url)?.[1];
}

afterEach(() => {
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("Street View: link uitlezen (parseStreetViewUrl)", () => {
  it("leest plaats, kijkrichting, gezichtsveld en foto-id uit een echte link", () => {
    expect(parseStreetViewUrl(STRAIGHT_AHEAD_URL)).toEqual(straightAheadParams);
  });

  it("rekent de kanteling om naar pitch: omhoog kijken geeft een negatieve pitch", () => {
    // pitch = 90 − kanteling = 90 − 126,31
    expect(parseStreetViewUrl(LOOKING_UP_URL).pitch).toBeCloseTo(-36.31, 2);
  });

  it("accepteert een negatieve hoogte, voor plekken onder NAP", () => {
    expect(parseStreetViewUrl(BELOW_SEA_LEVEL_URL)).toEqual({
      lat: 52.3147909,
      lng: 4.8758622,
      heading: 94.46,
      pitch: 0,
      fov: 75,
      panoId: "FgSAKb5Onb9AooQcSxfELQ",
    });
  });

  it("weigert een gewone kaartlink en legt uit dat het geen Street View is", () => {
    const mapLink = "https://www.google.com/maps/@52.1833412,6.0548965,15z";
    expect(() => parseStreetViewUrl(mapLink)).toThrow(/gewone kaartlocatie/);
  });

  it("weigert een link zonder @-coördinaten", () => {
    const searchLink =
      "https://www.google.com/maps/search/?api=1&query=bicycle+shop";
    expect(() => parseStreetViewUrl(searchLink)).toThrow(
      /Kon geen Street View gegevens/,
    );
  });

  it("weigert een Street View-link zonder foto-id", () => {
    const withoutPanoId =
      "https://www.google.com/maps/@52.1,6.05,10a,75y,49h,90t/data=!3m1!1e1";
    expect(() => parseStreetViewUrl(withoutPanoId)).toThrow(/foto-id/);
  });
});

describe("Street View: voorvertoning-URL (buildStreetViewThumbnailUrl)", () => {
  it("bouwt een URL zonder API-key voor een afbeelding van 640 × 400", () => {
    expect(
      buildStreetViewThumbnailUrl("BjdrQCpk2ioh8cKo77VL8A", 49.61, 0),
    ).toBe(
      "https://streetviewpixels-pa.googleapis.com/v1/thumbnail?cb_client=maps_sv.tactile&w=640&h=400&pitch=0&panoid=BjdrQCpk2ioh8cKo77VL8A&yaw=49.61",
    );
  });
});

describe("Street View: embed-URL (buildEmbedPbUrl)", () => {
  it("bouwt een embed-URL zonder API-key uit de uitgelezen waarden", () => {
    expect(buildEmbedPbUrl(straightAheadParams)).toBe(
      "https://www.google.com/maps/embed?pb=!1m0!3m2!1sen!2sus!4v0!6m8!1m7!1sBjdrQCpk2ioh8cKo77VL8A!2m2!1d52.1833412!2d6.0548965!3f49.61!4f0!5f1",
    );
  });

  it("draait het teken van pitch om, omdat de embed omhoog positief rekent", () => {
    const url = buildEmbedPbUrl({ ...straightAheadParams, pitch: -36.31 });
    expect(pbField(url, "4f")).toBe("36.31");
  });

  it("gebruikt altijd het breedste beeld (5f = 1), ongeacht het gezichtsveld", () => {
    // Het veld 5f is een zoomniveau, geen gezichtsveld in graden.
    const url = buildEmbedPbUrl({ ...straightAheadParams, fov: 120 });
    expect(pbField(url, "5f")).toBe("1");
  });
});

describe("Street View: korte link herleiden (resolveShareLink)", () => {
  it("volgt de omleiding van een korte link naar de Street View-URL", async () => {
    stubFetch(redirectTo(STREET_VIEW_TARGET));
    await expect(resolveShareLink(SHORT_LINK)).resolves.toBe(
      STREET_VIEW_TARGET,
    );
  });

  it("haalt een /maps/place/-URL met coördinaten niet nog eens op", async () => {
    // Google zou dan doorsturen naar de cookiemelding op consent.google.com.
    const placeUrl =
      "https://www.google.com/maps/place/Grote+Markt,+Groningen/@53.2190305,6.5681625,9a,75y,357.05h,121.67t/data=!3m1!1e1";
    const fetchMock = stubFetch(redirectTo(placeUrl));

    await expect(resolveShareLink(SHORT_LINK)).resolves.toBe(placeUrl);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("weigert een link buiten Google Maps zonder die op te halen", async () => {
    const fetchMock = stubFetch();
    await expect(
      resolveShareLink("https://evil.example.com/maps/@1,1,10a"),
    ).rejects.toThrow(/Google Maps links/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("weigert een omleiding naar een site buiten Google Maps", async () => {
    stubFetch(redirectTo("https://evil.example.com/phish"));
    await expect(resolveShareLink(SHORT_LINK)).rejects.toThrow(
      /Google Maps links/,
    );
  });

  it("geeft het op als de omleidingen niet ophouden", async () => {
    stubFetch(redirectTo(SHORT_LINK));
    await expect(resolveShareLink(SHORT_LINK)).rejects.toThrow(/omleidingen/);
  });
});

describe("Street View: voorvertoning ophalen (fetchThumbnailAsDataUrl)", () => {
  it("geeft de opgehaalde afbeelding terug als data-URL", async () => {
    const bytes = new Uint8Array([1, 2, 3, 4]);
    stubFetch(
      fakeResponse({
        headers: { "content-type": "image/jpeg", "content-length": "4" },
        body: bytes.buffer,
      }),
    );

    await expect(fetchThumbnailAsDataUrl(THUMBNAIL_URL)).resolves.toBe(
      `data:image/jpeg;base64,${Buffer.from(bytes).toString("base64")}`,
    );
  });

  it("weigert een afbeelding van een andere site zonder die op te halen", async () => {
    const fetchMock = stubFetch();
    await expect(
      fetchThumbnailAsDataUrl(
        "https://evil.example.com/v1/thumbnail?panoid=abc",
      ),
    ).rejects.toThrow(/Ongeldige bron/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("weigert een antwoord dat geen afbeelding is", async () => {
    stubFetch(fakeResponse({ headers: { "content-type": "text/html" } }));
    await expect(fetchThumbnailAsDataUrl(THUMBNAIL_URL)).rejects.toThrow(
      /bestandstype/,
    );
  });
});
