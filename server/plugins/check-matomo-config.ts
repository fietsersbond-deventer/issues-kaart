/**
 * Meldt bij de start een half ingestelde Matomo-configuratie. Zonder site-ID
 * laadt de browser geen tracker, en zonder URL of token weigert de proxy elk
 * verzoek: dan wordt er stilletjes niets gemeten.
 */
export function missingMatomoSettings(config: {
  matomo?: { url?: string; authToken?: string };
  public?: { matomo?: { siteId?: string } };
}): string[] {
  const settings = {
    NUXT_MATOMO_URL: config.matomo?.url,
    NUXT_MATOMO_AUTH_TOKEN: config.matomo?.authToken,
    NUXT_PUBLIC_MATOMO_SITE_ID: config.public?.matomo?.siteId,
  };
  const missing = Object.entries(settings)
    .filter(([, value]) => !value)
    .map(([name]) => name);
  // Niets ingesteld betekent: Matomo staat bewust uit.
  return missing.length === Object.keys(settings).length ? [] : missing;
}

export default defineNitroPlugin(() => {
  const missing = missingMatomoSettings(useRuntimeConfig());
  if (missing.length) {
    console.error(
      `[matomo] Onvolledige configuratie, er wordt niets gemeten. Ontbreekt: ${missing.join(", ")}`,
    );
  }
});
