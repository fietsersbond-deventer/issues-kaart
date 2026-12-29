import type { Category, CategoryUpdate } from "~~/shared/types/Category";

export const useCategories = defineStore("categories", () => {
  // Use manual refresh approach for better reactivity control
  const { data: categories, refresh } = useFetch<Category[]>("/api/categories");

  // Changes by other clients, and those missed while disconnected.
  const ws = useRealtime();
  onScopeDispose(
    ws.subscribe((message) => {
      if (message.type === "categories-changed") void refresh();
    }),
  );
  onScopeDispose(ws.onReconnect(() => void refresh()));

  function getCategory(id: number | undefined): Category | undefined {
    return categories.value?.find((category) => category.id === id);
  }

  function getUsedIds() {
    return $fetch<number[]>("/api/admin/categories/usage");
  }

  async function create(category: Partial<Category>) {
    const result = await $fetch<Category>("/api/categories", {
      method: "POST",
      body: category,
    });
    await refresh();
    return result;
  }

  async function update(id: number, updates: CategoryUpdate) {
    const result = await $fetch<Category>(`/api/categories/${id}`, {
      method: "PATCH",
      body: updates,
    });

    // Refresh the data from server to ensure UI updates
    refresh();

    return result;
  }

  async function remove(id: number) {
    const result = await $fetch<{ success: boolean }>(`/api/categories/${id}`, {
      method: "DELETE",
    });

    if (result.success) {
      await refresh();
    }

    return result;
  }

  return {
    categories,
    getCategory,
    refresh,
    getUsedIds,
    create,
    update,
    remove,
  };
});
