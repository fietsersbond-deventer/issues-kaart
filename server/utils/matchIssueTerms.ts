import { escapeLikePattern } from "~~/server/utils/escapeLikePattern";
import { internalTagsCondition } from "~~/server/utils/issueTags";

/** SQL die een kolom met een zoekterm vergelijkt, ongeacht hoofdletters. */
export function contains(column: string): string {
  return `${column} LIKE ? ESCAPE '\\' COLLATE NOCASE`;
}

function tagMatches(includeInternalTags: boolean): string {
  return `EXISTS (
  SELECT 1 FROM issue_tags it JOIN tags t ON t.id = it.tag_id
  WHERE it.issue_id = i.id ${internalTagsCondition(includeInternalTags)}
    AND (${contains("t.description")} OR ${contains("t.label")} OR ${contains("t.tag")})
)`;
}

/**
 * SQL-voorwaarde voor onderwerpen (alias `i`) waarin minstens één zoekterm
 * voorkomt: in de titel, de tekst, een tag of een van de `extraConditions`.
 * Interne tags tellen alleen mee met `includeInternalTags`.
 * Elke `?` in een voorwaarde wordt met de zoekterm gevuld.
 */
export function matchIssueTerms(
  terms: string[],
  {
    includeInternalTags,
    extraConditions = [],
  }: { includeInternalTags: boolean; extraConditions?: string[] },
): { sql: string; params: string[] } {
  const termMatches = [
    contains("i.title"),
    contains("i.plain_text"),
    tagMatches(includeInternalTags),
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
