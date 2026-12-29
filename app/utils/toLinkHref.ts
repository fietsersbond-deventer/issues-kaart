/**
 * Bepaalt of de tekst uit de linkdialoog van de editor een adres is, en maakt
 * daar een werkende link van. Null betekent: geen adres. De dialoog gebruikt de
 * tekst dan alleen als zoekterm voor onderwerpen.
 *
 * Zonder deze functie zou de browser "www.example.nl" zien als een pagina
 * binnen deze site, en de link openen als /kaart/www.example.nl.
 *
 * | Invoer                  | Resultaat                |
 * | ----------------------- | ------------------------ |
 * | https://example.nl/pad  | ongewijzigd              |
 * | /kaart/12               | ongewijzigd              |
 * | info@example.nl         | mailto:info@example.nl   |
 * | www.example.nl          | https://www.example.nl   |
 * | brug bij de Brink       | null                     |
 * | 12                      | null                     |
 * | javascript:alert(1)     | null                     |
 */
export function toLinkHref(text: string): string | null {
  // Al een volledig adres, of een pad (/), anker (#) of zoekopdracht (?) binnen
  // deze site. Andere protocollen, zoals javascript:, vallen bewust af.
  if (/^((https?|mailto|tel):|[/#?])\S+$/i.test(text)) return text;

  // Een e-mailadres: iets@iets.iets, zonder spaties.
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return `mailto:${text}`;

  // Een domeinnaam zonder https:// ervoor, eventueel met een pad erachter.
  if (/^[^\s/@]+\.[a-z]{2,}([/?#]\S*)?$/i.test(text)) return `https://${text}`;

  return null;
}
