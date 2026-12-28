import { getPlainText } from "~~/shared/utils/getPlainText";
import { getImageVersion } from "~~/server/utils/extractImageUrl";
import { sanitizeHtml } from "~~/shared/utils/sanitizeHtml";

/**
 * De kolommen van `issues` die uit de omschrijving volgen: de opgeschoonde
 * HTML, de tekst voor het zoeken en de versie van de afbeelding. Gebruik dit
 * bij elke wijziging van een omschrijving, zodat ze bij elkaar blijven passen.
 */
export function prepareIssueDescription(html: string) {
  const description = sanitizeHtml(html);
  return {
    description,
    plain_text: getPlainText(description),
    image_version: getImageVersion(description),
  };
}
