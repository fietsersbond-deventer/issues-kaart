// @ts-check
import { builtinModules } from "node:module";
import withNuxt from "./.nuxt/eslint.config.mjs";

const serverImports = {
  group: ["~~/server/**", "@@/server/**", "**/server/**", "\\#server/**"],
  allowTypeImports: true,
  message:
    "Import runtime code from shared instead of server; type-only schema imports are allowed.",
};
const serverPackages = {
  regex:
    "^(?:h3|nitropack|dotenv|nodemailer|postmark|@auth/core|nuxt-nodemailer)(?:$|/)",
  allowTypeImports: true,
  message:
    "Keep server-only packages out of browser and shared runtime modules.",
};
const nodeImports = {
  regex: `^(?:node:|(?:${builtinModules.join("|")})(?:$|/))`,
  message: "Browser and shared modules cannot import Node.js built-ins.",
};

const componentImports = {
  group: ["**/*.vue"],
  allowTypeImports: true,
  message:
    "Nuxt imports components automatically; use the component name in the template.",
};

export default withNuxt(
  { ignores: ["coverage/**", "playwright-report/**", "test-results/**"] },
  { linterOptions: { reportUnusedDisableDirectives: "error" } },
  {
    name: "project/typescript-policy",
    files: ["**/*.{ts,tsx,mts,cts,vue}"],
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/ban-ts-comment": [
        "error",
        {
          "ts-ignore": true,
          "ts-nocheck": true,
          "ts-expect-error": "allow-with-description",
          minimumDescriptionLength: 10,
        },
      ],
      "vue/html-self-closing": 0,
    },
  },
  {
    name: "project/vue-policy",
    files: ["**/*.vue"],
    rules: {
      // Destructure props with default values; never use withDefaults.
      "vue/define-props-destructuring": "error",
      // A destructured optional prop without a default is simply undefined.
      "vue/require-default-prop": "off",
    },
  },
  {
    name: "project/browser-boundaries",
    files: ["app/**/*.{ts,js,vue}", "shared/**/*.{ts,js}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            serverImports,
            serverPackages,
            nodeImports,
            componentImports,
          ],
        },
      ],
    },
  },
  {
    name: "project/shared-boundaries",
    files: ["shared/**/*.{ts,js}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            serverImports,
            serverPackages,
            nodeImports,
            {
              group: [
                "~/**",
                "@/**",
                "~~/app/**",
                "@@/app/**",
                "**/app/**",
                "\\#app",
                "\\#app/**",
                "\\#imports",
              ],
              message: "Shared modules must be independent of the Nuxt app.",
            },
          ],
        },
      ],
    },
  },
  {
    name: "project/shared-type-safety",
    files: ["shared/**/*.ts"],
    languageOptions: {
      parserOptions: {
        project: "./tsconfig.eslint.json",
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
      "@typescript-eslint/no-unsafe-assignment": "error",
      "@typescript-eslint/no-unsafe-member-access": "error",
    },
  },
);
