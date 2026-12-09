const entities: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/**
 * Maakt platte tekst veilig om in HTML te zetten, ook binnen een attribuut.
 * Gebruik sanitizeHtml voor HTML waarvan een deel mag blijven staan.
 */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (character) => entities[character]!);
}
