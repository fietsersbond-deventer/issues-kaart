// Tests voor de typecontroles op kaartgrenzen uit onbetrouwbare invoer
// (bijvoorbeeld een URL of opgeslagen instelling). Ze mogen nooit een fout
// gooien, alleen `false` teruggeven.
import { describe, expect, it } from "vitest";
import { isBoundsObject, isBoundsTuples } from "../app/types/IBounds";

describe("isBoundsObject", () => {
  it("accepteert een object met getallen voor south, west, north en east", () => {
    expect(isBoundsObject({ south: 52, north: 53, west: 6, east: 7 })).toBe(
      true,
    );
  });

  // Alles wat geen object is, of waarin een zijde ontbreekt of geen getal is.
  it.each([
    { description: "null", value: null },
    { description: "undefined", value: undefined },
    { description: "een tekst", value: "invalid" },
    { description: "een leeg object", value: {} },
    {
      description: "south als tekst",
      value: { south: "52", north: 53, west: 6, east: 7 },
    },
  ])("weigert $description", ({ value }) => {
    expect(isBoundsObject(value)).toBe(false);
  });
});

describe("isBoundsTuples", () => {
  it("accepteert twee coördinatenparen van getallen", () => {
    expect(
      isBoundsTuples([
        [6, 52],
        [7, 53],
      ]),
    ).toBe(true);
  });

  // Alles wat geen lijst van precies twee paren met twee getallen is.
  it.each([
    { description: "null", value: null },
    { description: "undefined", value: undefined },
    { description: "een object", value: {} },
    { description: "een lege lijst", value: [] },
    { description: "twee keer null", value: [null, null] },
    { description: "een onvolledig tweede paar", value: [[1, 2], [3]] },
    {
      description: "een tekst in een paar",
      value: [
        [1, "2"],
        [3, 4],
      ],
    },
  ])("weigert $description", ({ value }) => {
    expect(isBoundsTuples(value)).toBe(false);
  });
});
