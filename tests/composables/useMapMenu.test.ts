// @vitest-environment jsdom
//
// Het zijpaneel van de kaart. Mocks: useState is een gewone ref per sleutel.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { vueGlobals } from "../helpers/vue";
import { useMapMenu } from "../../app/composables/useMapMenu";

beforeEach(() => {
  vueGlobals();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("zijpaneel", () => {
  it("alle componenten zien of het zijpaneel open is", () => {
    const first = useMapMenu();
    const second = useMapMenu();

    first.open.value = true;

    expect(second.open.value).toBe(true);
  });
});
