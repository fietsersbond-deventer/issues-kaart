/**
 * Adres voor een ingetypte link, of null als de tekst geen adres is. Een los
 * nummer blijft staan: vanaf /kaart/<slug> verwijst dat naar /kaart/<nummer>.
 */
export function toLinkHref(text: string): string | null {
  if (/^((https?|mailto|tel):|[/#?])\S+$/i.test(text) || /^\d+$/.test(text)) {
    return text;
  }
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return `mailto:${text}`;
  if (/^[^\s/@]+\.[a-z]{2,}([/?#]\S*)?$/i.test(text)) return `https://${text}`;
  return null;
}
