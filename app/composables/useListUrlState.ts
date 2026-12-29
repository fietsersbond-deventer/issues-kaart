import { refDebounced } from "@vueuse/core";

const SEARCH_DEBOUNCE_MS = 300;
const DEFAULT_PAGE_SIZE = 10;
/** De zoek-API geeft hoogstens zoveel onderwerpen per pagina. */
const MAX_PAGE_SIZE = 100;

/**
 * Zoekterm (?s=), pagina en paginagrootte van de lijst. Ze staan in de URL, net als
 * de filters op categorie en tag, zodat een selectie te delen is en blijft staan bij
 * het wisselen tussen kaart en lijst. Wijzigingen gaan met push, zodat de terugknop
 * ze ongedaan maakt.
 */
export function useListUrlState() {
  const route = useRoute();
  const router = useRouter();

  function updateQuery(
    changes: Record<string, string | undefined>,
    { replace = false } = {},
  ) {
    const query = Object.fromEntries(
      Object.entries({ ...route.query, ...changes }).filter(
        ([, value]) => value !== undefined,
      ),
    );
    return replace ? router.replace({ query }) : router.push({ query });
  }

  const urlSearch = computed(() =>
    typeof route.query.s === "string" ? route.query.s : "",
  );

  const page = computed({
    get: () => {
      const value = Number(route.query.page);
      return Number.isInteger(value) && value > 0 ? value : 1;
    },
    set: (value: number) =>
      updateQuery({ page: value > 1 ? String(value) : undefined }),
  });

  const itemsPerPage = computed({
    get: () => {
      const value = Number(route.query.pageSize);
      return Number.isInteger(value) && value > 0 && value <= MAX_PAGE_SIZE
        ? value
        : DEFAULT_PAGE_SIZE;
    },
    // Een andere paginagrootte geeft andere pagina's: begin bij de eerste.
    set: (value: number) =>
      updateQuery({
        pageSize: value !== DEFAULT_PAGE_SIZE ? String(value) : undefined,
        page: undefined,
      }),
  });

  // Het zoekveld verandert meteen; de URL, en dus de zoekvraag, volgt na een pauze.
  const search = ref(urlSearch.value);
  const debouncedSearch = refDebounced(
    computed(() => search.value ?? ""),
    SEARCH_DEBOUNCE_MS,
  );
  watch(debouncedSearch, (value) => {
    if (value !== urlSearch.value)
      updateQuery({ s: value || undefined, page: undefined });
  });
  // Volg wijzigingen van de URL van elders, zoals terug- en vooruitbladeren.
  watch(urlSearch, (value) => {
    if (value !== debouncedSearch.value) search.value = value;
  });

  // Onthoud de zoekvraag, zodat de link naar de lijst die na een bezoek aan de kaart
  // terugzet. Alleen op de lijst zelf: route verandert ook bij het verlaten.
  const { rememberListQuery } = useListQuery();
  watch(
    () => route.query,
    (query) => {
      if (route.path === "/lijst") rememberListQuery(query);
    },
    { immediate: true },
  );

  // Een ander filter geeft andere pagina's: begin bij de eerste.
  watch([() => route.query.cat, () => route.query.tag], () => {
    // replace: de filterwijziging zelf staat al in de geschiedenis
    if (route.query.page) updateQuery({ page: undefined }, { replace: true });
  });

  return { page, itemsPerPage, search, urlSearch };
}
