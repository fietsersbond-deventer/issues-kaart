import icons from "@iconify-json/mdi/icons.json";
import metadata from "@iconify-json/mdi/metadata.json";
import type { MdiIcon } from "~~/shared/types/MdiIcon";
import { buildMdiIconIndex } from "~~/server/utils/mdiIconIndex";

let index: MdiIcon[] | undefined;

/**
 * Alle MDI-iconen met hun tags en aliassen, voor de icoonkiezer in beheer.
 * De gegevens komen uit het lokale Iconify-pakket, zodat de browser geen
 * externe bron hoeft aan te spreken.
 */
export default defineEventHandler((event) => {
  index ??= buildMdiIconIndex(icons, metadata.categories ?? {});
  // Verandert alleen met een nieuwe versie van het pakket. private: bij het
  // antwoord kan een sessiecookie zitten, en die mag niet in een gedeelde cache.
  setHeader(event, "Cache-Control", "private, max-age=86400");
  return index;
});
