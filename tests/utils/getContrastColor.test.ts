// Tests voor getContrastColor: de tekstkleur (wit of zwart) op een
// achtergrondkleur. Wit heeft de voorkeur zolang het contrast met wit minstens
// 3:1 is (WCAG-minimum voor grote tekst en grafische elementen).
import { describe, it, expect } from "vitest";
import { getContrastColor } from "../../app/utils/getContrastColor";

// ---------------------------------------------------------------------------
// Hulpfuncties
// ---------------------------------------------------------------------------

const WHITE = "#ffffff";
const BLACK = "#000000";
const WCAG_MIN_CONTRAST = 3;

/** Relatieve luminantie volgens WCAG 2.x, voor een kleur als "#rrggbb". */
function luminance(hexColor: string): number {
  const hex = hexColor.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((start) =>
    parseInt(hex.slice(start, start + 2), 16),
  );
  const toLinear = (channel: number) => {
    const sRGB = channel / 255;
    return sRGB <= 0.03928
      ? sRGB / 12.92
      : Math.pow((sRGB + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r!) + 0.7152 * toLinear(g!) + 0.0722 * toLinear(b!);
}

/** Contrastverhouding tussen twee kleuren volgens WCAG (1 tot 21). */
function contrastRatio(color1: string, color2: string): number {
  const [lighter, darker] = [luminance(color1), luminance(color2)].sort(
    (a, b) => b - a,
  );
  return (lighter! + 0.05) / (darker! + 0.05);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("getContrastColor", () => {
  // Donkere kleuren en middentonen met minstens 3:1 contrast met wit.
  it.each([
    { color: "#000000" },
    { color: "#1a1a1a" },
    { color: "#333333" },
    { color: "#1F921F" },
    { color: "#2196F3" },
    { color: "#808080" },
  ])("kiest wit op $color", ({ color }) => {
    expect(contrastRatio(color, WHITE)).toBeGreaterThanOrEqual(
      WCAG_MIN_CONTRAST,
    );
    expect(getContrastColor(color)).toBe(WHITE);
  });

  // Lichte kleuren en middentonen met minder dan 3:1 contrast met wit.
  it.each([
    { color: "#ffffff" },
    { color: "#f0f0f0" },
    { color: "#dddddd" },
    { color: "#32CD32" },
    { color: "#4CAF50" },
    { color: "#FFC107" },
  ])("kiest zwart op $color", ({ color }) => {
    expect(contrastRatio(color, WHITE)).toBeLessThan(WCAG_MIN_CONTRAST);
    expect(getContrastColor(color)).toBe(BLACK);
  });

  it("gooit een fout bij een kleur zonder #", () => {
    expect(() => getContrastColor("ffffff")).toThrow();
  });
});
