// @vitest-environment jsdom
//
// Street View in een omschrijving.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { vueGlobals } from "../helpers/vue";
import { useStreetViewEmbeds } from "../../app/composables/useStreetViewEmbeds";

beforeEach(() => {
  vueGlobals();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("useStreetViewEmbeds", () => {
  const EMBED_SRC = "https://www.google.com/maps/embed?pb=test";

  /**
   * Een omschrijving met een opgeslagen Street View-blok (alleen een
   * voorvertoning) en een gewone alinea. Klikken worden, net als in de app,
   * op de hele omschrijving afgehandeld.
   */
  function renderDescription() {
    const description = document.createElement("div");
    description.innerHTML = `<div class="streetview-embed" data-embed-src="${EMBED_SRC}"><img src="data:image/png;base64,YQ=="></div><p>Andere tekst</p>`;
    document.body.append(description);
    const embeds = useStreetViewEmbeds();
    description.addEventListener("click", embeds.handleClick);
    return { description, embeds };
  }

  const click = (element: Element) =>
    element.dispatchEvent(new MouseEvent("click", { bubbles: true }));

  it("laadt Street View niet bij een klik op de voorvertoning zonder laadknop", () => {
    const { description } = renderDescription();
    click(description.querySelector("img")!);
    expect(description.querySelector("iframe")).toBeNull();
  });

  it("voegt één laadknop toe, ook als activate vaker draait", () => {
    const { description, embeds } = renderDescription();
    embeds.activate(description);
    embeds.activate(description);
    expect(description.querySelectorAll("button")).toHaveLength(1);
  });

  it("vervangt de voorvertoning door Street View na een klik op de laadknop", () => {
    const { description, embeds } = renderDescription();
    embeds.activate(description);
    description.querySelector("button")!.click();
    const iframe = description.querySelector("iframe")!;
    expect(iframe.src).toBe(EMBED_SRC);
    expect(iframe.title).toBe("Street View");
    expect(description.querySelector("img")).toBeNull();
  });

  it("laadt Street View maar één keer", () => {
    const { description, embeds } = renderDescription();
    embeds.activate(description);
    description.querySelector("button")!.click();
    click(description.querySelector("iframe")!);
    expect(description.querySelectorAll("iframe")).toHaveLength(1);
  });

  it("negeert een klik buiten het Street View-blok", () => {
    const { description, embeds } = renderDescription();
    embeds.activate(description);
    click(description.querySelector("p")!);
    expect(description.querySelector("iframe")).toBeNull();
  });

  it("negeert een klik zonder element als doel", () => {
    const { embeds } = renderDescription();
    expect(() => embeds.handleClick(new MouseEvent("click"))).not.toThrow();
  });
});
