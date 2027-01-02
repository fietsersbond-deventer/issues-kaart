export const useTagFilters = defineStore("tagFilters", () => {
  const route = useRoute();
  const router = useRouter();

  const tagsApi = useTagsApi();

  // the tags from query ?tag=bike+safe
  const requestedTags = computed(() => {
    const { tag } = route.query;
    if (typeof tag !== "string") return [];
    return [...new Set(tag.split(/[+,\s]+/).filter(Boolean))];
  });

  // Tags that do not exist (anymore) or are hidden from visitors are ignored,
  // but stay in the URL so the filter works after logging in.
  const selectedTags = computed(() =>
    tagsApi.isLoaded
      ? requestedTags.value.filter((tag) => tagsApi.list.includes(tag))
      : requestedTags.value,
  );
  const hasUnavailableTags = computed(
    () => selectedTags.value.length < requestedTags.value.length,
  );

  function hasTag(tag: string) {
    return selectedTags.value.includes(tag);
  }

  async function toggleTag(tag: string) {
    const tags = hasTag(tag)
      ? selectedTags.value.filter((selected) => selected !== tag)
      : [...selectedTags.value, tag];

    const query = { ...route.query };
    if (tags.length > 0) query.tag = tags.sort().join("+");
    else delete query.tag;

    // push: a selection can be undone with the browser back button
    await router.push({ query });
  }

  return { selectedTags, hasUnavailableTags, hasTag, toggleTag };
});
