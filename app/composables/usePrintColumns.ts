import { useLocalStorage } from "@vueuse/core";

export type PrintColumn =
  | "id"
  | "image"
  | "title"
  | "category"
  | "tags"
  | "internalTags"
  | "comment"
  | "map"
  | "qr"
  | "notes";

/** All print columns, in the order in which they are printed. */
export const PRINT_COLUMNS: { value: PrintColumn; title: string }[] = [
  { value: "id", title: "Nummer" },
  { value: "image", title: "Foto" },
  { value: "title", title: "Onderwerp" },
  { value: "category", title: "Categorie" },
  { value: "tags", title: "Tags" },
  { value: "internalTags", title: "Interne tags" },
  { value: "comment", title: "Laatste opmerking" },
  { value: "map", title: "Kaartje" },
  { value: "qr", title: "QR-code" },
  { value: "notes", title: "Notities" },
];

const DEFAULT_COLUMNS: PrintColumn[] = ["image", "title", "qr"];

/** Older versions stored category and tags as one choice. */
const LEGACY_COLUMNS: Record<string, PrintColumn[]> = {
  categories: ["category", "tags"],
};

/**
 * The columns chosen for printing a selection of issues, kept in localStorage.
 * Read after mounting, which keeps hydration consistent.
 */
export function usePrintColumns() {
  const storedColumns = useLocalStorage<string[]>(
    "print-columns",
    DEFAULT_COLUMNS,
    { initOnMounted: true },
  );

  // Ignores unknown names, e.g. from an older version, and keeps the print order.
  const columns = computed({
    get: () => {
      const stored = storedColumns.value.flatMap(
        (column) => LEGACY_COLUMNS[column] ?? [column],
      );
      return PRINT_COLUMNS.map(({ value }) => value).filter((column) =>
        stored.includes(column),
      );
    },
    set: (value: PrintColumn[]) => {
      storedColumns.value = value;
    },
  });

  function isVisible(column: PrintColumn) {
    return columns.value.includes(column);
  }

  return { columns, isVisible };
}
