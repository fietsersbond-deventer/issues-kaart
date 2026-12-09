/** Het publieke adres van deze site, zonder slash aan het eind. */
export function appUrl(): string {
  const url = process.env.NUXT_PUBLIC_APP_URL;
  if (!url) {
    throw new Error("NUXT_PUBLIC_APP_URL is niet ingesteld");
  }
  return url.replace(/\/$/, "");
}
