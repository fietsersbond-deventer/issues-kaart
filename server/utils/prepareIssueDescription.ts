import type { DatabaseSync } from "node:sqlite";
import { getPlainText } from "~~/shared/utils/getPlainText";
import { getImageVersion } from "~~/server/utils/issueImageUrl";
import { storeImages } from "~~/server/utils/images";
import { sanitizeHtml } from "~~/shared/utils/sanitizeHtml";

/**
 * De kolommen van `issues` die uit de omschrijving volgen: de opgeschoonde
 * HTML, de tekst voor het zoeken en de versie van de afbeelding. Gebruik dit
 * bij elke wijziging van een omschrijving, zodat ze bij elkaar blijven passen.
 * Slaat ook de foto's op; roep dit dus aan in de transactie van de wijziging.
 */
export function prepareIssueDescription(db: DatabaseSync, html: string) {
  const description = storeImages(db, sanitizeHtml(html));
  return {
    description,
    plain_text: getPlainText(description),
    image_version: getImageVersion(description),
  };
}
