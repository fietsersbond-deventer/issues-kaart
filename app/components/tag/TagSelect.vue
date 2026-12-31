<template>
  <component
    :is="canCreateTags ? VCombobox : VAutocomplete"
    v-model="selected"
    :items="items"
    item-title="title"
    item-value="value"
    :return-object="false"
    :label="label"
    multiple
    chips
    closable-chips
    clearable
    hide-selected
    clear-on-select
  >
    <template #chip="{ item, props: chipProps }">
      <Tag :tag="resolveTag(item)" :filterable="false" v-bind="chipProps" />
    </template>

    <template #item="{ props: itemProps, item }">
      <v-list-item v-bind="itemProps">
        <template #title>
          <Tag :tag="resolveTag(item)" :filterable="false" />
        </template>
      </v-list-item>
    </template>
  </component>
</template>

<script setup lang="ts">
import { VAutocomplete, VCombobox } from "vuetify/components";
import type { Tag } from "~~/shared/types/Tag";

const selected = defineModel<string[]>({ required: true });
const { existingOnly = false } = defineProps<{
  label?: string;
  /** Geen nieuwe tags, ook niet voor wie ze mag aanmaken. */
  existingOnly?: boolean;
}>();

const { available } = useAdminSections();
// Zonder rechten op Tags alleen bestaande tags: geen vrije invoer.
const canCreateTags = computed(
  () => !existingOnly && available.value.includes("tags"),
);

const tagsApi = useTagsApi();
const { getTag } = tagsApi;
const { tags } = storeToRefs(tagsApi);

type Option = string | { title: string; value: string };

// Een nieuw ingetypte tag is een kale string; getTag maakt daar tijdelijk een Tag van
function resolveTag(option: Option): Tag {
  return getTag(typeof option === "string" ? option : option.value);
}

const items = computed(() =>
  tags.value.map((tag) => ({
    title: tag.label || tag.tag,
    value: tag.tag,
  })),
);
</script>
