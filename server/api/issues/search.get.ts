import { getDb } from "~~/server/utils/db";
import { issueImageUrl } from "~~/server/utils/issueImageUrl";
import {
  getTagsForIssueIds,
  normalizeTag,
  internalTagsCondition,
} from "~~/server/utils/issueTags";
import { getCommentTextsForIssueIds } from "~~/server/utils/comments";
import { contains, matchIssueTerms } from "~~/server/utils/matchIssueTerms";
import { getMatches } from "~~/shared/utils/getMatches";
import { parseSearchTerms } from "~~/shared/utils/parseSearchTerms";

/**
 * Search endpoint
 *
 */
export default defineEventHandler(async (event) => {
  const db = getDb();
  const query = getQuery(event);

  const getStringParam = (key: string, defaultValue: string): string => {
    const value = query[key];
    if (value === undefined) return defaultValue;
    if (typeof value !== "string") {
      throw createError({
        statusCode: 400,
        message: `Invalid ${key} parameter`,
      });
    }
    return value;
  };

  const parseBoundedInteger = (
    key: string,
    defaultValue: number,
    maximum: number,
  ): number => {
    const value = getStringParam(key, String(defaultValue));
    if (!/^\d+$/.test(value)) {
      throw createError({
        statusCode: 400,
        message: `Invalid ${key} parameter`,
      });
    }
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > maximum) {
      throw createError({
        statusCode: 400,
        message: `Invalid ${key} parameter`,
      });
    }
    return parsed;
  };

  const orderFields: Record<string, string> = {
    id: "i.id",
    title: "i.title",
    category_id: "i.category_id",
    category: "cat.name",
    created_at: "i.created_at",
    updated_at: "i.updated_at",
  };
  const orderBy = `COALESCE(${orderFields.updated_at}, ${orderFields.created_at})`;
  const requestedOrder = "desc";

  const page = parseBoundedInteger("page", 1, 10_000);
  const itemsPerPage = parseBoundedInteger("itemsPerPage", 10, 100);
  const search = getStringParam("search", "");
  if (search.length > 200) {
    throw createError({ statusCode: 400, message: "Search query is too long" });
  }

  // ?cat=1,2 limits results to any of these categories (same format as the map)
  const categoryParam = getStringParam("cat", "");
  const categoryIds = categoryParam
    .split(",")
    .filter(Boolean)
    .map((id) => {
      if (!/^\d+$/.test(id)) {
        throw createError({
          statusCode: 400,
          message: "Invalid cat parameter",
        });
      }
      return Number(id);
    });

  const isAuthenticated = Boolean(event.context.user);

  // ?tag=a+b limits results to issues having all these tags. Like the map, it
  // ignores tags that do not exist or are hidden from visitors.
  const findTag = db.prepare(
    `SELECT 1 FROM tags t WHERE t.tag = ? ${internalTagsCondition(isAuthenticated)}`,
  );
  const tags = [
    ...new Set(
      getStringParam("tag", "")
        .split(/[+,\s]/)
        .map(normalizeTag)
        .filter((tag): tag is string => Boolean(tag)),
    ),
  ].filter((tag) => findTag.get(tag));

  const searchTerms = parseSearchTerms(search);

  const conditions: string[] = [];
  const whereParams: (string | number)[] = [];
  if (searchTerms.length) {
    // The list also searches the category name and, when logged in, comments.
    const extraConditions = [contains("cat.name")];
    if (isAuthenticated) {
      extraConditions.push(`EXISTS (
        SELECT 1 FROM comments c
        WHERE c.issue_id = i.id AND c.deleted_at IS NULL AND ${contains("c.plain_text")}
      )`);
    }
    const matches = matchIssueTerms(searchTerms, {
      includeInternalTags: isAuthenticated,
      extraConditions,
    });
    conditions.push(matches.sql);
    whereParams.push(...matches.params);
  }
  if (categoryIds.length) {
    conditions.push(
      `i.category_id IN (${categoryIds.map(() => "?").join(", ")})`,
    );
    whereParams.push(...categoryIds);
  }
  for (const tag of tags) {
    conditions.push(`EXISTS (
        SELECT 1 FROM issue_tags it JOIN tags t ON t.id = it.tag_id
        WHERE it.issue_id = i.id AND t.tag = ?
      )`);
    whereParams.push(tag);
  }
  const whereClause = conditions.length
    ? `WHERE ${conditions.join(" AND ")}`
    : "";
  // The id tiebreaker keeps the order, and thus the pages, stable.
  const orderClause = `ORDER BY ${orderBy} ${requestedOrder}, i.id DESC`;

  // ?idsOnly=1 returns the ids of all matches, without paging, so a list
  // selection can include every result (see the print selection).
  if (getStringParam("idsOnly", "") === "1") {
    const idRows = db
      .prepare(
        `SELECT i.id
         FROM issues i
         LEFT JOIN categories cat ON cat.id = i.category_id
         ${whereClause}
         ${orderClause}`,
      )
      .all(...whereParams) as { id: number }[];
    return { ids: idRows.map((row) => row.id) };
  }

  const countRow = db
    .prepare(
      `SELECT COUNT(*) AS total
       FROM issues i
       LEFT JOIN categories cat ON cat.id = i.category_id
       ${whereClause}`,
    )
    .get(...whereParams) as { total: number };

  const offset = (page - 1) * itemsPerPage;
  // Not the description: it holds the images and is not needed for searching.
  const sqlStatement = `SELECT i.id, i.slug, i.title, i.image_version, i.plain_text, i.category_id, i.created_at, i.updated_at,
      cat.name AS category_name${
        isAuthenticated
          ? `,
      (SELECT COUNT(*) FROM comments c WHERE c.issue_id = i.id AND c.deleted_at IS NULL) AS comment_count`
          : ""
      }
     FROM issues i
     LEFT JOIN categories cat ON cat.id = i.category_id
     ${whereClause}
     ${orderClause}
     LIMIT ? OFFSET ?
     `;
  const rows = db
    .prepare(sqlStatement)
    .all(...whereParams, itemsPerPage, offset);

  const tagsByIssueId = getTagsForIssueIds(
    db,
    rows.map((row) => row.id as number),
    { includeInternalTags: isAuthenticated },
  );
  const commentTextsByIssueId = isAuthenticated
    ? getCommentTextsForIssueIds(
        db,
        rows.map((row) => row.id as number),
      )
    : new Map<number, string[]>();

  const items = rows.map((issue) => {
    const { image_version, plain_text, category_name, ...issueFields } = issue;
    const plainTextDescription =
      typeof plain_text === "string" ? plain_text : "";
    const commentSnippets = (
      commentTextsByIssueId.get(issue.id as number) ?? []
    ).flatMap((commentText) =>
      searchTerms.flatMap((term) =>
        getMatches(commentText, term, 5).map((text) => ({
          text,
          source: "comment" as const,
        })),
      ),
    );

    const result: Record<string, unknown> = {
      ...issueFields,
      tags: tagsByIssueId.get(issue.id as number) ?? [],
      snippets: [
        ...searchTerms.flatMap((term) =>
          getMatches(plainTextDescription, term, 5).map((text) => ({
            text,
            source: "description" as const,
          })),
        ),
        ...commentSnippets,
      ],
    };

    result.imageUrl = issueImageUrl(
      issue.id as number,
      typeof image_version === "string" ? image_version : null,
    );

    return result;
  });

  return {
    items,
    total: countRow.total,
  };
});
