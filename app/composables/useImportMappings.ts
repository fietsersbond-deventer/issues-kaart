import type { FeatureCollection } from "geojson";
import type {
  CategoryMappings,
  ImportSettings,
  TagMappings,
} from "~~/shared/types/GeojsonImport";
import type { ImportCategoryRow } from "~/types/ImportCategoryRow";
import type { ImportTagRow } from "~/types/ImportTagRow";
import type { ImportFile } from "~/utils/readImportFile";
import { listCategoryValues } from "~~/shared/utils/geojsonImport";
import {
  defaultCategoryColor,
  nearestCategoryColor,
} from "~~/shared/utils/categoryColors";

/** Koppelt de waarden uit een importbestand aan categorieën en tags. */
export function useImportMappings(
  collection: Ref<FeatureCollection | null>,
  settings: Ref<ImportSettings>,
  kmzImages: Ref<ImportFile["images"]>,
) {
  const rows = ref<ImportCategoryRow[]>([]);
  const tagRows = ref<ImportTagRow[]>([]);

  // Object-URL's voor iconen uit een KMZ-archief, zodat ze getoond kunnen worden.
  const iconUrls = new Map<string, string>();

  function iconUrl(icon: string): string | undefined {
    if (/^https?:\/\//i.test(icon)) return icon;
    const image = kmzImages.value.get(icon);
    if (!image) return undefined;
    let url = iconUrls.get(icon);
    if (!url) {
      url = URL.createObjectURL(
        new Blob([image.bytes as BlobPart], { type: image.type }),
      );
      iconUrls.set(icon, url);
    }
    return url;
  }

  function revokeIconUrls() {
    iconUrls.forEach((url) => URL.revokeObjectURL(url));
    iconUrls.clear();
  }
  onUnmounted(revokeIconUrls);

  // Bouwt de categorierijen opnieuw op als het bestand of het categorieveld
  // verandert. Keuzes voor waarden die er nog zijn, blijven behouden.
  watch(
    [collection, () => settings.value.categoryField],
    ([loaded, categoryField]) => {
      if (!loaded) return;
      const previous = new Map(rows.value.map((row) => [row.value, row]));
      rows.value = listCategoryValues(loaded, categoryField ?? undefined).map(
        ({ value, count, color, icon }, index) =>
          previous.get(value) ?? {
            value,
            count,
            selected: true,
            categoryId: undefined,
            newName: value,
            // De paletkleur die het dichtst bij de kleur uit het bestand ligt.
            newColor: color
              ? nearestCategoryColor(color)
              : defaultCategoryColor(index),
            sourceColor: color,
            sourceIcon: icon && iconUrl(icon),
          },
      );
    },
  );

  // Hetzelfde voor de tagrijen en het tagveld.
  watch([collection, () => settings.value.tagField], ([loaded, tagField]) => {
    if (!loaded || !tagField) {
      tagRows.value = [];
      return;
    }
    const previous = new Map(tagRows.value.map((row) => [row.value, row]));
    tagRows.value = listCategoryValues(loaded, tagField).map(
      ({ value, count, color, icon }) =>
        previous.get(value) ?? {
          value,
          count,
          tags: [],
          sourceColor: color,
          sourceIcon: icon && iconUrl(icon),
        },
    );
  });

  const tagMappings = computed<TagMappings>(() =>
    Object.fromEntries(
      tagRows.value
        .filter((row) => row.tags.length)
        .map((row) => [row.value, row.tags]),
    ),
  );

  const mappings = computed<CategoryMappings>(() => {
    const result: CategoryMappings = {};
    for (const row of rows.value) {
      if (!row.selected || row.categoryId === undefined) continue;
      result[row.value] =
        row.categoryId === "new"
          ? { name: row.newName.trim(), color: row.newColor }
          : { category_id: row.categoryId };
    }
    return result;
  });

  const newCategoryCount = computed(
    () =>
      new Set(
        Object.values(mappings.value)
          .filter((target) => "name" in target)
          .map((target) => (target as { name: string }).name.toLowerCase()),
      ).size,
  );

  /** Wist alle keuzes en geeft de iconen vrij. */
  function reset() {
    revokeIconUrls();
    rows.value = [];
    tagRows.value = [];
  }

  return { rows, tagRows, mappings, tagMappings, newCategoryCount, reset };
}
