const DEFAULT_SINGULAR = "onderwerp";
const DEFAULT_PLURAL = "onderwerpen";

function lowerFirst(text: string) {
  return text.charAt(0).toLocaleLowerCase("nl-NL") + text.slice(1);
}

function upperFirst(text: string) {
  return text.charAt(0).toLocaleUpperCase("nl-NL") + text.slice(1);
}

/**
 * The word a department uses for an issue ("onderwerp", "knelpunt", ...), set in
 * the texts table under `issue.singular` and `issue.plural`. Reads the cached
 * texts that app.vue loads; an empty or missing text falls back to "onderwerp".
 */
export function useIssueTerms() {
  const { getText } = useCachedTexts();

  function term(key: string, fallback: string) {
    return computed(() => lowerFirst(getText(key)?.text.trim() || fallback));
  }

  const singular = term("issue.singular", DEFAULT_SINGULAR);
  const plural = term("issue.plural", DEFAULT_PLURAL);
  const capitalSingular = computed(() => upperFirst(singular.value));
  const capitalPlural = computed(() => upperFirst(plural.value));

  return { singular, plural, capitalSingular, capitalPlural };
}
