import type { Tag } from "~~/shared/types/Tag";

export const useTagsApi = defineStore("tags", () => {
  const {
    data: tags,
    refresh: refreshTags,
    status,
  } = useFetch<Tag[]>("/api/tags", {
    default: () => [],
  });

  // Stays true while the list is loaded again.
  const isLoaded = ref(false);
  watch(
    status,
    (value) => {
      if (value === "success") isLoaded.value = true;
    },
    { immediate: true, flush: "sync" },
  );

  // Changes by other clients, and those missed while disconnected.
  const ws = useRealtime();
  onScopeDispose(
    ws.subscribe((message) => {
      if (message.type === "tags-changed") void refreshTags();
    }),
  );
  onScopeDispose(ws.onReconnect(() => void refreshTags()));

  const list = computed(() => tags.value.map((tag) => tag.tag));

  function getTag(slug: string): Tag {
    return (
      tags.value?.find((item) => item.tag === slug) ?? {
        id: -1,
        tag: slug,
        label: slug,
        description: null,
        icon: null,
        internal: false,
      }
    );
  }

  async function create(payload: {
    tag: string;
    label?: string | null;
    description?: string | null;
    icon?: string | null;
    internal?: boolean;
  }) {
    const result = await $fetch<Tag>("/api/tags", {
      method: "POST",
      body: payload,
    });
    await refreshTags();
    return result;
  }

  async function update(
    tagId: number,
    payload: {
      tag?: string;
      label?: string | null;
      description?: string | null;
      icon?: string | null;
      internal?: boolean;
    },
  ) {
    const result = await $fetch<Tag>(`/api/tags/${tagId}`, {
      method: "PATCH",
      body: payload,
    });
    await refreshTags();
    return result;
  }

  async function remove(tagId: number) {
    const result = await $fetch<{ success: boolean }>(`/api/tags/${tagId}`, {
      method: "DELETE",
    });
    if (result.success) {
      await refreshTags();
    }
    return result;
  }

  return {
    tags,
    isLoaded,
    list,
    getTag,
    create,
    update,
    remove,
    refreshTags,
  };
});
