import { escapeLikePattern } from "~~/server/utils/escapeLikePattern";

/** SQL die een kolom met een zoekterm vergelijkt, ongeacht hoofdletters. */
export function contains(column: string): string {
  return `${column} LIKE ? ESCAPE '\\' COLLATE NOCASE`;
}

const TAG_MATCHES = `EXISTS (
  SELECT 1 FROM issue_tags it JOIN tags t ON t.id = it.tag_id
  WHERE it.issue_id = i.id
    AND (${contains("t.description")} OR ${contains("t.label")} OR ${contains("t.tag")})
)`;

/**
 * SQL-voorwaarde voor onderwerpen (alias `i`) waarin minstens één zoekterm
 * voorkomt: in de titel, de tekst, een tag of een van de `extraConditions`.
 * Elke `?` in een voorwaarde wordt met de zoekterm gevuld.
 */
export function matchIssueTerms(
  terms: string[],
  extraConditions: string[] = [],
): { sql: string; params: string[] } {
  const termMatches = [
    contains("i.title"),
    contains("i.plain_text"),
    TAG_MATCHES,
    ...extraConditions,
  ].join(" OR ");
  const placeholders = termMatches.split("?").length - 1;
  return {
    sql: `(${terms.map(() => termMatches).join(" OR ")})`,
    params: terms.flatMap((term) =>
      Array<string>(placeholders).fill(`%${escapeLikePattern(term)}%`),
    ),
  };
}
