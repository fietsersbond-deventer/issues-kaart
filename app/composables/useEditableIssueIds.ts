/**
 * Splitst een selectie voor een bulkactie: onderwerpen die iemand anders
 * bewerkt, doen niet mee. `skippedText` meldt hoeveel dat er zijn, of is leeg.
 */
export function useEditableIssueIds(issueIds: () => number[]) {
  const { singular, plural } = useIssueTerms();
  const { getEditAvailability } = useIssueLocks();

  const editableIds = computed(() =>
    issueIds().filter((id) => getEditAvailability(id).canEdit),
  );
  const skippedText = computed(() => {
    const skipped = issueIds().length - editableIds.value.length;
    if (skipped === 0) return "";
    return skipped === 1
      ? `1 ${singular.value} wordt door iemand anders bewerkt en wordt overgeslagen.`
      : `${skipped} ${plural.value} worden door iemand anders bewerkt en worden overgeslagen.`;
  });

  return { editableIds, skippedText };
}
