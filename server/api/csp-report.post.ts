/**
 * Ontvangt meldingen van de browser als iets de Content-Security-Policy
 * overtreedt (zie security in nuxt.config.ts). Eén regel per melding in de
 * log, zodat de policy afgedwongen kan worden zodra er geen meldingen meer
 * komen die bij de app horen.
 */
export default defineEventHandler(async (event) => {
  const body = await readBody(event).catch(() => undefined);
  const report = (body as { "csp-report"?: Record<string, unknown> })?.[
    "csp-report"
  ];
  if (report) {
    const field = (name: string) => String(report[name] ?? "-").slice(0, 300);
    console.warn(
      "[csp]",
      field("effective-directive"),
      "blocked:",
      field("blocked-uri"),
      "page:",
      field("document-uri"),
    );
  }
  setResponseStatus(event, 204);
  return null;
});
