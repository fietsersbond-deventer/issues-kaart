// @vitest-environment jsdom
//
// Tests voor het icoon bij een zoekresultaat (MapSearchResultIcon.vue) en de
// collectienaam waarop het icoon gekozen wordt (getCollectionId). VIcon is
// vervangen door een <i> die het gekozen icoon in `data-icon` zet.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount } from "@vue/test-utils";
import MapSearchResultIcon from "../../../app/components/map/MapSearchResultIcon.vue";
import { getCollectionId } from "../../../app/utils/getCollectionId";
import { vueGlobals } from "../../helpers/vue";

const baseResult = { label: "x", lat: 1, lon: 1 };

beforeEach(() => {
  vueGlobals();
  vi.stubGlobal("getCollectionId", getCollectionId);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Het icoon dat MapSearchResultIcon toont voor een resultaat met deze velden. */
function iconFor(item: object) {
  const wrapper = mount(MapSearchResultIcon, {
    props: { item: { ...baseResult, ...item } },
    global: {
      stubs: {
        VIcon: { props: ["icon"], template: "<i :data-icon='icon' />" },
      },
    },
  });
  return wrapper.get("i").attributes("data-icon");
}

describe("getCollectionId", () => {
  it("gebruikt het type van het resultaat", () => {
    expect(getCollectionId({ ...baseResult, type: "adres" })).toBe("adres");
  });

  it("valt terug op collection_id uit de ruwe PDOK-gegevens", () => {
    const item = {
      ...baseResult,
      raw: { properties: { collection_id: "plaats" } },
    };
    expect(getCollectionId(item)).toBe("plaats");
  });

  it("geeft niets terug als beide ontbreken", () => {
    expect(getCollectionId(baseResult)).toBeUndefined();
  });
});

describe("MapSearchResultIcon", () => {
  // Elke bekende collectie heeft een eigen icoon; anders volgt een marker.
  it.each([
    { case: "een plaats", item: { type: "plaats" }, icon: "mdi-city" },
    {
      case: "een onbekende collectie",
      item: { type: "straat" },
      icon: "mdi-map-marker",
    },
    {
      case: "een resultaat zonder collectie",
      item: {},
      icon: "mdi-map-marker",
    },
  ])("toont $icon voor $case", ({ item, icon }) => {
    expect(iconFor(item)).toBe(icon);
  });
});
