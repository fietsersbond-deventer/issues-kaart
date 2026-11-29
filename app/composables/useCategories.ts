import type { Legend } from "~~/server/database/schema";

export type LegendUsage = Record<
  number,
  {
    usage_count: number;
    used_by_issues: Array<{ id: number; slug: string; title: string }>;
  }
>;

export const useCategories = defineStore("categories", () => {
  const { token } = useAuth();

  const headers = computed(() => ({
    "Content-Type": "application/json",
    Authorization: `Bearer ${token.value?.replace("Bearer ", "")}`,
  }));

  // Use manual refresh approach for better reactivity control
  const { data: categories, refresh } = useFetch<Legend[]>("/api/legends", {});

  // Changes by other clients, and those missed while disconnected.
  const ws = useRealtime();
  onScopeDispose(
    ws.subscribe((message) => {
      if (message.type === "categories-changed") void refresh();
    }),
  );
  onScopeDispose(ws.onReconnect(() => void refresh()));

  async function getUsage() {
    const result = await $fetch<
      Record<
        string,
        {
          usage_count: number;
          used_by_issues: Array<{ id: number; slug: string; title: string }>;
        }
      >
    >("/api/admin/legends/usage", {
      headers: headers.value,
    });
    return result as LegendUsage;
  }

  async function create(legend: Partial<Legend>) {
    const result = await $fetch<Legend>("/api/legends", {
      method: "POST",
      body: legend,
      headers: headers.value,
    });
    await refresh();
    return result;
  }

  async function update(id: number, updates: Partial<Legend>) {
    const result = await $fetch<Legend>(`/api/legends/${id}`, {
      method: "PATCH",
      body: updates,
      headers: headers.value,
    });

    // Refresh the data from server to ensure UI updates
    refresh();

    return result;
  }

  async function remove(id: number) {
    const result = await $fetch<{ success: boolean }>(`/api/legends/${id}`, {
      method: "DELETE",
      headers: headers.value,
    });

    if (result.success) {
      await refresh();
    }

    return result;
  }

  return {
    categories,
    refresh,
    getUsage,
    create,
    update,
    remove,
  };
});
