import type { Comment } from "~~/shared/types/Comment";

export function useCommentsApi() {
  async function list(issueId: number): Promise<Comment[]> {
    return await $fetch<Comment[]>(`/api/issues/${issueId}/comments`, {
      method: "GET",
    });
  }

  async function create(issueId: number, body: string): Promise<Comment> {
    return await $fetch<Comment>(`/api/issues/${issueId}/comments`, {
      method: "POST",
      body: { body },
    });
  }

  async function update(commentId: number, body: string): Promise<Comment> {
    return await $fetch<Comment>(`/api/comments/${commentId}`, {
      method: "PATCH",
      body: { body },
    });
  }

  async function remove(
    commentId: number,
    hard = false,
  ): Promise<{ id: number; deleted: boolean; soft?: boolean }> {
    return await $fetch<{ id: number; deleted: boolean; soft?: boolean }>(
      `/api/comments/${commentId}${hard ? "?hard=true" : ""}`,
      {
        method: "DELETE",
      },
    );
  }

  return {
    list,
    create,
    update,
    remove,
  };
}
