// Tests voor de lintregels van de repository (eslint.config.mjs). Elke test
// lint een stukje code met de echte ESLint-configuratie, alsof het in het
// opgegeven bestand staat, en controleert welke regels melden. Zie
// docs/linting.md voor de achtergrond van de regels.
import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

// ---------------------------------------------------------------------------
// Hulpfuncties
// ---------------------------------------------------------------------------

const eslint = new ESLint();

/** Een bestand in shared/ dat in het TypeScript-programma van de lint zit. */
const TYPED_SHARED_FILE = "shared/types/Issue.ts";

/** Het laden van de door Nuxt gegenereerde configuratie duurt lang. */
const CONFIG_LOAD_TIMEOUT_MS = 60_000;

// Laad de configuratie één keer vooraf, zodat de afzonderlijke tests snel zijn.
beforeAll(async () => {
  await eslint.calculateConfigForFile("app/utils/example.ts");
  await eslint.lintText("export const value = 1;", {
    filePath: TYPED_SHARED_FILE,
  });
}, CONFIG_LOAD_TIMEOUT_MS);

/** De regels die melden als `code` in het bestand `filePath` zou staan. */
async function reportedRules(code: string, filePath: string) {
  // Regels met type-informatie werken alleen voor bestanden in het
  // TypeScript-programma; een verzonnen bestand in shared/ zit daar niet in.
  if (filePath.startsWith("shared/")) filePath = TYPED_SHARED_FILE;
  const results = await eslint.lintText(code, { filePath });
  return results.flatMap((result) =>
    result.messages.map((message) => message.ruleId),
  );
}

const vueScript = (code: string) => `<script setup lang="ts">${code}</script>`;

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("TypeScript-commentaar dat fouten onderdrukt", () => {
  // @ts-nocheck mag nooit; @ts-expect-error alleen met een uitleg van voldoende lengte.
  it.each([
    { comment: "// @ts-nocheck" },
    { comment: "// @ts-expect-error" },
    { comment: "// @ts-expect-error: short" },
  ])("weigert '$comment'", async ({ comment }) => {
    const code = `${comment}\nexport const value: string = 1;`;
    expect(await reportedRules(code, "scripts/example.ts")).toContain(
      "@typescript-eslint/ban-ts-comment",
    );
  });
});

describe("imports over de grens tussen browser, server en gedeelde code", () => {
  // Browsercode (app/) mag geen servercode, serverpakketten (zoals h3 en
  // nodemailer) of Node-modules laden; gedeelde code (shared/) ook niet, en
  // evenmin browsercode of Nuxt-imports.
  it.each([
    {
      code: 'import { getDb } from "~~/server/utils/db";',
      filePath: "app/utils/example.ts",
    },
    {
      code: 'export { getDb } from "../../server/utils/db";',
      filePath: "app/utils/example.ts",
    },
    {
      code: 'import { getDb } from "#server/utils/db";',
      filePath: "app/utils/example.ts",
    },
    { code: 'import fs from "node:fs";', filePath: "shared/example.ts" },
    {
      code: 'import { readBody as read } from "h3";',
      filePath: "app/utils/example.ts",
    },
    {
      code: 'export { default as mail } from "nodemailer";',
      filePath: "shared/example.ts",
    },
    { code: 'import fs from "fs/promises";', filePath: "app/utils/example.ts" },
    {
      code: 'import { useState } from "#imports";',
      filePath: "shared/example.ts",
    },
    {
      code: 'import value from "../app/utils/example";',
      filePath: "shared/example.ts",
    },
    {
      code: vueScript('import fs from "node:fs";'),
      filePath: "app/components/Example.vue",
    },
  ])("weigert in $filePath: $code", async ({ code, filePath }) => {
    expect(await reportedRules(code, filePath)).toContain(
      "no-restricted-imports",
    );
  });

  // Alleen types uit server/ of h3, gewone browserbibliotheken, en Node-modules
  // in scripts/ en server/ zijn toegestaan.
  it.each([
    {
      code: 'import type { User } from "~~/server/database/schema";',
      filePath: "app/utils/example.ts",
    },
    {
      code: 'import type { Issue } from "./types/Issue";',
      filePath: "shared/example.ts",
    },
    {
      code: 'import type { H3Event } from "h3";',
      filePath: "app/utils/example.ts",
    },
    {
      code: 'import { click } from "ol/events/condition";',
      filePath: "app/utils/example.ts",
    },
    { code: 'import fs from "node:fs";', filePath: "scripts/example.ts" },
    { code: 'import fs from "node:fs";', filePath: "server/utils/example.ts" },
  ])("staat toe in $filePath: $code", async ({ code, filePath }) => {
    expect(await reportedRules(code, filePath)).not.toContain(
      "no-restricted-imports",
    );
  });
});

describe("componenten importeren", () => {
  const filePath = "app/components/Example.vue";

  it("weigert een component uit een .vue-bestand", async () => {
    const code = vueScript('import Tag from "~/components/tag/Tag.vue";');
    expect(await reportedRules(code, filePath)).toContain(
      "no-restricted-imports",
    );
  });

  it.each([
    { code: 'import type Tag from "~/components/tag/Tag.vue";' },
    { code: 'import { NuxtLink } from "#components";' },
  ])("staat toe: $code", async ({ code }) => {
    expect(await reportedRules(vueScript(code), filePath)).not.toContain(
      "no-restricted-imports",
    );
  });
});

describe("Vue-props", () => {
  it.each([
    {
      description: "props met withDefaults",
      code: "const props = withDefaults(defineProps<{ size?: number }>(), { size: 1 }); console.log(props.size);",
    },
    {
      description: "niet-gedestructureerde props",
      code: "const props = defineProps<{ size: number }>(); console.log(props.size);",
    },
  ])("weigert $description", async ({ code }) => {
    expect(
      await reportedRules(vueScript(code), "app/components/Example.vue"),
    ).toContain("vue/define-props-destructuring");
  });

  it("accepteert gedestructureerde props met standaardwaarde en een optionele prop zonder", async () => {
    const rules = await reportedRules(
      vueScript(
        "const { size = 1, label } = defineProps<{ size?: number; label?: string }>(); console.log(size, label);",
      ),
      "app/components/Example.vue",
    );
    expect(rules).not.toContain("vue/define-props-destructuring");
    expect(rules).not.toContain("vue/require-default-prop");
  });
});

describe("regels met type-informatie", () => {
  it.each([
    {
      description: "een promise waarop niet gewacht wordt",
      code: "export const result = Promise.resolve(1); result;",
      ruleId: "@typescript-eslint/no-floating-promises",
    },
    {
      description: "een async callback waar een gewone functie verwacht wordt",
      code: "declare function consume(callback: () => void): void; consume(async () => { await Promise.resolve(); });",
      ruleId: "@typescript-eslint/no-misused-promises",
    },
    {
      description: "het resultaat van JSON.parse in een variabele zonder type",
      code: "export const result: unknown = JSON.parse('{}'); const value = JSON.parse('{}'); export { value };",
      ruleId: "@typescript-eslint/no-unsafe-assignment",
    },
    {
      description: "een eigenschap lezen van het resultaat van JSON.parse",
      code: "export const result: unknown = JSON.parse('{}').payload;",
      ruleId: "@typescript-eslint/no-unsafe-member-access",
    },
  ])("weigert $description", async ({ code, ruleId }) => {
    expect(await reportedRules(code, TYPED_SHARED_FILE)).toContain(ruleId);
  });

  it("accepteert afgewachte promises en JSON.parse naar unknown", async () => {
    const rules = await reportedRules(
      "export async function decode() { await Promise.resolve(); const value: unknown = JSON.parse('{}'); return value; }",
      TYPED_SHARED_FILE,
    );
    const promiseOrUnsafeRules = rules.filter(
      (rule) =>
        rule?.startsWith("@typescript-eslint/no-unsafe") ||
        rule === "@typescript-eslint/no-floating-promises" ||
        rule === "@typescript-eslint/no-misused-promises",
    );
    expect(promiseOrUnsafeRules).toEqual([]);
  });
});

describe("TypeScript-regels in alle mappen", () => {
  const folders = [
    { filePath: "app/utils/example.ts" },
    { filePath: "server/utils/example.ts" },
    { filePath: "shared/example.ts" },
    { filePath: "tests/example.test.ts" },
    { filePath: "scripts/example.ts" },
    { filePath: "e2e/example.ts" },
    { filePath: "eslint-rules/example.ts" },
  ];

  it.each(folders)(
    "weigert het type any in $filePath",
    async ({ filePath }) => {
      expect(
        await reportedRules("export const value: any = 1;", filePath),
      ).toContain("@typescript-eslint/no-explicit-any");
    },
  );

  it.each(folders)(
    "weigert @ts-ignore, ook met uitleg, in $filePath",
    async ({ filePath }) => {
      const code =
        "// @ts-ignore: a sufficiently long explanation\nexport const value = 1;";
      expect(await reportedRules(code, filePath)).toContain(
        "@typescript-eslint/ban-ts-comment",
      );
    },
  );

  it.each(folders)(
    "staat @ts-expect-error met uitleg toe in $filePath",
    async ({ filePath }) => {
      const code =
        "// @ts-expect-error: intentional invalid input for validation\nexport const value: string = 1;";
      expect(await reportedRules(code, filePath)).not.toContain(
        "@typescript-eslint/ban-ts-comment",
      );
    },
  );
});
