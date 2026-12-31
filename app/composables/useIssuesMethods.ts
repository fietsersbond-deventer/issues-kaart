import type { Issue, NewIssue } from "~~/shared/types/Issue";
import type { BulkEditIssue } from "~/utils/summarizeBulkChanges";

/**
 * CRUD methods for issues - available without creating a store
 * Use this when you only need the methods and don't need to subscribe to issues data
 */
export function useIssuesMethods() {
  function get(id: number | string) {
    return $fetch<Issue>(`/api/issues/${id}`, {
      method: "GET",
    });
  }

  function getUpdatedBy(id: number | string) {
    return $fetch<{
      updated_by_name: string | null;
      updated_at: string | null;
    }>(`/api/issues/${id}/updated-by`, {
      method: "GET",
    });
  }

  async function create(body: NewIssue) {
    const issue = await $fetch<Issue>("/api/issues", {
      method: "POST",
      body,
    });
    return issue;
  }

  async function update(id: number, body: Issue) {
    const issue = await $fetch<Issue>(`/api/issues/${id}`, {
      method: "PATCH",
      body,
    });
    return issue;
  }

  function getUniqueSlug(slug: string, issueId?: number) {
    return $fetch<{ slug: string }>("/api/issues/slug", {
      method: "POST",
      body: { slug, issueId },
    });
  }

  async function remove(id: number) {
    const result = await $fetch<{ id: number }>(`/api/issues/${id}`, {
      method: "DELETE",
    });
    return { id: result.id };
  }

  /** De categorie en tags van alle onderwerpen, zoals ze nu zijn opgeslagen. */
  function getCategoriesAndTags() {
    return $fetch<BulkEditIssue[]>("/api/issues", {
      query: { fields: "id,category_id,tags" },
    });
  }

  /** Wijzigt meerdere onderwerpen tegelijk; geeft de gewijzigde id's terug. */
  function updateMany(
    ids: number[],
    changes: { category_id?: number; addTags: string[]; removeTags: string[] },
  ) {
    return $fetch<{ ids: number[] }>("/api/issues/bulk-update", {
      method: "POST",
      body: { ids, ...changes },
    });
  }

  /** Deletes several issues at once; returns the ids that were deleted. */
  function removeMany(ids: number[]) {
    return $fetch<{ ids: number[] }>("/api/issues/bulk-delete", {
      method: "POST",
      body: { ids },
    });
  }

  /** De hashes van de foto's die uit de opgeslagen tekst zijn gehaald. */
  function getRemovedImages(id: number) {
    return $fetch<string[]>(`/api/issues/${id}/removed-images`);
  }

  async function deleteRemovedImage(id: number, hash: string) {
    await $fetch(`/api/issues/${id}/removed-images/${hash}`, {
      method: "DELETE",
    });
  }

  function getImageUrl(id: number): string {
    return `/api/issues/${id}/image`;
  }

  return {
    get,
    getUpdatedBy,
    create,
    update,
    getUniqueSlug,
    remove,
    getCategoriesAndTags,
    updateMany,
    removeMany,
    getRemovedImages,
    deleteRemovedImage,
    getImageUrl,
  };
}
