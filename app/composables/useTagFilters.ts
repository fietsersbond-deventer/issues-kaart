export const useTagFilters = defineStore("tagFilters", () => {
  const route = useRoute();
  const router = useRouter();

  // get the selected tags from query ?tag=bike+safe
  const selectedTags = computed(() => {
    const { tag } = route.query;
    if (typeof tag !== "string") return [];
    return [...new Set(tag.split(/[+,\s]+/).filter(Boolean))];
  });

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

  return { selectedTags, hasTag, toggleTag };
});
