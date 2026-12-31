import { getDb } from "~~/server/utils/db";
import { issueImageUrl } from "~~/server/utils/issueImageUrl";
import {
  getTagsForIssueIds,
  normalizeTag,
  internalTagsCondition,
} from "~~/server/utils/issueTags";

type IssueRow = {
  id?: number;
  slug?: string;
  title?: string;
  description?: string;
  image_version?: string | null;
  category_id?: number;
  geometry?: string;
  created_at?: string;
};

/**
 * Flexible endpoint to fetch issues with optional field selection
 * Query parameters:
 * - fields: comma-separated list of fields to return (e.g., "id,title,color,geometry")
 *   If not specified, returns all fields except description
 *
 * Examples:
 * - /api/issues?fields=id,title,color,geometry (for map view)
 * - /api/issues?fields=id,title,category_id,category_name,created_at (for admin list)
 * - /api/issues (all fields except description)
 */
export default defineEventHandler(async (event) => {
  const db = getDb();
  const query = getQuery(event);
  const requestedFields = query.fields ? String(query.fields).split(",") : null;
  const requestedTag = normalizeTag(query.tag);
  const includeInternalTags = Boolean(event.context.user);

  // Define available fields and their SQL expressions
  const availableFields = {
    id: "i.id",
    slug: "i.slug",
    title: "i.title",
    description: "i.description",
    category_id: "i.category_id",
    geometry: "i.geometry",
    created_at: "i.created_at",
    imageUrl: "i.image_version", // Special field - will be processed
    tags: "i.id", // Special field - will be processed
  };

  let selectFields: string;
  let includeGeometry = true;
  let includeImageUrl = false;
  let includeTags = false;

  if (requestedFields && requestedFields.length > 0) {
    // Validate and build SELECT clause from requested fields
    const validFields = requestedFields.filter(
      (field) => field.trim() in availableFields,
    );

    if (validFields.length === 0) {
      throw createError({
        statusCode: 400,
        message: "No valid fields specified",
      });
    }

    // Check if imageUrl is requested
    includeImageUrl = validFields.includes("imageUrl");
    includeTags = validFields.some((field) => field.trim() === "tags");

    // Build select fields; imageUrl is built from the stored image version,
    // so the (large) descriptions are not read.
    const sqlFields = validFields.map((field) => {
      if (field.trim() === "imageUrl") {
        return "i.id, i.image_version"; // We'll process this after fetching
      }
      if (field.trim() === "tags") {
        return "i.id"; // We'll process this after fetching
      }
      return availableFields[field.trim() as keyof typeof availableFields];
    });

    selectFields = [...new Set(sqlFields)].join(", "); // Remove duplicates

    includeGeometry = validFields.includes("geometry");
  } else {
    // Zonder description: die kan lang zijn en is hier niet nodig.
    selectFields = `i.id, i.slug, i.title, i.image_version, i.category_id, i.geometry, i.created_at`;
    includeImageUrl = true; // Include imageUrl processing for full data
    includeTags = true;
  }

  const whereClause = requestedTag
    ? `WHERE EXISTS (
        SELECT 1
        FROM issue_tags it
        JOIN tags t ON t.id = it.tag_id
        WHERE it.issue_id = i.id AND t.tag = ? ${internalTagsCondition(includeInternalTags)}
      )`
    : "";
  const values = requestedTag ? [requestedTag] : [];

  const rows = db
    .prepare(
      `SELECT ${selectFields}
     FROM issues i
     ${whereClause}
     ORDER BY i.created_at DESC`,
    )
    .all(...values) as IssueRow[];

  const tagsByIssueId = includeTags
    ? getTagsForIssueIds(
        db,
        rows
          .map((issue) => issue.id)
          .filter((id): id is number => typeof id === "number"),
        { includeInternalTags },
      )
    : new Map<number, string[]>();

  // Process results
  return rows.map((issue) => {
    const result: Record<string, unknown> = { ...issue };

    // Parse geometry if included
    if (includeGeometry && typeof issue.geometry === "string") {
      result.geometry = JSON.parse(issue.geometry);
    }

    // Add imageUrl if requested (returns URL path, not actual data)
    if (includeImageUrl && typeof issue.id === "number") {
      result.imageUrl = issueImageUrl(issue.id, issue.image_version);
    }
    delete result.image_version;

    if (includeTags) {
      result.tags =
        typeof issue.id === "number" ? (tagsByIssueId.get(issue.id) ?? []) : [];
    }

    return result;
  });
});
