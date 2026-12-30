import { createHash } from "node:crypto";
import type { H3Event } from "h3";
import { getDb } from "./db";
import { ATTRIBUTION_VERSION } from "./googleAttribution";
import { parseImageVariant } from "~~/shared/utils/imageVariants";

/**
 * Cachesleutel voor afbeeldingen. Meerdere sites delen één cache maar hebben
 * eigen onderwerpen met dezelfde ID's, dus de sleutel bevat de hostname van het
 * request (achter een reverse proxy: X-Forwarded-Host).
 *
 * Verder alleen het onderwerp, het formaat en de huidige afbeeldingsversie uit
 * de database, niet de querystring: een verzonnen ?v= of extra parameter maakt
 * dan geen nieuwe cache-entry, en een nieuwe afbeelding krijgt meteen een
 * nieuwe sleutel. Een ongeldig formaat geeft een fout, en fouten cachet Nitro
 * niet.
 *
 * Nitro gebruikt deze sleutel in plaats van de standaardsleutel (pad + query).
 */
export function imageCacheKey(event: H3Event): string {
  const host = getRequestHost(event, { xForwardedHost: true }).toLowerCase();
  const hash = (value: string) =>
    createHash("sha256").update(value).digest("hex").slice(0, 16);
  // Nitro verwijdert tekens buiten \w, dus punten en dubbele punten worden "_".
  // De hash voorkomt botsingen tussen bijvoorbeeld "a.b" en "a_b" en begrenst de lengte.
  const readableHost = host.replace(/\W/g, "_").slice(0, 60);

  const [path = "", search = ""] = event.path.split("?");
  const id = /^\/api\/issues\/([^/]+)\/image$/.exec(path)?.[1] ?? "";
  const variant =
    parseImageVariant(Object.fromEntries(new URLSearchParams(search))) ??
    "invalid";
  const row = getDb()
    .prepare("SELECT image_version FROM issues WHERE id = ?")
    .get(id) as { image_version: string | null } | undefined;
  const version = row?.image_version ?? "none";

  return `image_${readableHost}_${hash(host).slice(0, 8)}_${hash(`${id}:${variant}:${version}:${ATTRIBUTION_VERSION}`)}`;
}
