<!-- eslint-disable vue/valid-v-slot -->
<template>
  <v-card class="mb-4">
    <v-card-title
      v-if="!isPrinting"
      class="d-flex align-center"
      style="gap: 16px"
    >
      <v-text-field
        v-model="search"
        label="Zoek"
        dense
        hide-details
        clearable
      />
      <slot name="actions" />
    </v-card-title>
    <v-card-text>
      <TablePagination
        v-if="!isPrinting"
        v-model:page="page"
        v-model:items-per-page="itemsPerPage"
        :total-items="totalItems"
      />
      <v-data-table-server
        v-model:page="page"
        v-model:items-per-page="itemsPerPage"
        v-model="selected"
        :show-select="selectable"
        :headers="headers"
        :items="items"
        :items-length="totalItems"
        item-value="id"
        class="elevation-1"
        density="compact"
        :loading="pending"
        hide-default-footer
        @click:row="onRowClick"
      >
        <template #item.imageUrl="{ item }">
          <component
            :is="linkComponent"
            v-if="item.imageUrl"
            v-bind="linkAttrs(item)"
          >
            <v-img
              :src="thumbnailUrl(item.imageUrl)"
              :alt="item.title"
              class="thumbnail"
              :height="100"
              width="fit-content"
            >
              <template #placeholder>
                <div class="d-flex align-center justify-center fill-height">
                  <v-progress-circular
                    color="grey-lighten-4"
                    indeterminate
                  ></v-progress-circular>
                </div>
              </template>
            </v-img>
          </component>
        </template>

        <template #item.category="{ item }">
          <component :is="linkComponent" v-bind="linkAttrs(item)">
            <div class="category-grid">
              <CategoryChip v-if="item.category" :category="item.category" />
              <Tag v-for="tag in item.tags" :key="tag" :tag="getTag(tag)" />
            </div>
          </component>
        </template>

        <!-- emphasizeFilter escapes all result text before adding mark tags. -->
        <!-- eslint-disable vue/no-v-html -->
        <template #item.title="{ item }">
          <component :is="linkComponent" v-bind="linkAttrs(item)">
            <template v-if="item.snippets?.length">
              <b v-html="emphasizeFilter(item.title)" />
              <div
                v-for="(snippet, index) in item.snippets"
                :key="index"
                class="d-flex align-center ga-1"
              >
                <v-icon
                  v-if="snippet.source === 'comment'"
                  size="14"
                  color="primary"
                  aria-label="Resultaat in opmerking"
                >
                  mdi-comment-text-outline
                </v-icon>
                <span v-html="emphasizeFilter(snippet.text)" />
              </div>
            </template>
            <template v-else>
              <span v-html="emphasizeFilter(item.title)" />
            </template>
          </component>
        </template>
        <!-- eslint-enable vue/no-v-html -->

        <template #item.actions="{ item }">
          <div class="issue-actions">
            <v-btn
              v-if="!item.isConnected"
              icon
              variant="text"
              color="error"
              size="small"
              disabled
              :aria-label="`${item.title}: verbinding verbroken`"
            >
              <v-icon>mdi-wifi-off</v-icon>
              <v-tooltip activator="parent" location="top">
                Verbinding verbroken - bewerken en verwijderen is niet mogelijk
              </v-tooltip>
            </v-btn>
            <v-btn
              v-else-if="item.isLockedByOther"
              icon
              variant="text"
              color="warning"
              size="small"
              :aria-label="`${item.title} bewerkt door ${item.isLockedByOther}`"
              @click.stop
            >
              <v-icon>mdi-lock-outline</v-icon>
              <v-tooltip activator="parent" location="top">
                Dit issue wordt momenteel bewerkt door
                {{ item.isLockedByOther }}
              </v-tooltip>
            </v-btn>
            <span v-if="!item.canEdit" aria-hidden="true" />
            <template v-else>
              <v-btn
                icon="mdi-pencil"
                variant="text"
                color="primary"
                size="small"
                :aria-label="`${item.title} bewerken`"
                @click.stop="emit('edit', item)"
              />
              <v-btn
                icon="mdi-delete"
                variant="text"
                color="error"
                size="small"
                :aria-label="`${item.title} verwijderen`"
                @click.stop="emit('delete', item)"
              />
            </template>
            <v-btn
              icon="mdi-information-outline"
              variant="text"
              size="small"
              :aria-label="`Informatie over ${item.title}`"
              @click.stop="emit('info', item)"
            />
            <v-badge
              :content="item.comment_count ?? 0"
              :model-value="(item.comment_count ?? 0) > 0"
              color="primary"
              offset-x="8"
              offset-y="8"
            >
              <v-btn
                icon="mdi-comment-outline"
                variant="text"
                size="small"
                :aria-label="`Opmerkingen bij ${item.title}`"
                @click.stop="emit('comments', item)"
              />
            </v-badge>
          </div>
        </template>
      </v-data-table-server>
      <TablePagination
        v-if="!isPrinting"
        v-model:page="page"
        v-model:items-per-page="itemsPerPage"
        :total-items="totalItems"
      />
    </v-card-text>
  </v-card>
</template>

<script setup lang="ts">
import { useMediaQuery } from "@vueuse/core";
import { NuxtLink } from "#components";
import CategoryChip from "~/components/category/CategoryChip.vue";
import type { IssueEditAvailability } from "~/composables/useIssueLocks";
import type { IssueSearchItem } from "~~/shared/types/IssueSearch";
import { thumbnailUrl } from "~/utils/thumbnailUrl";

type IssueSearchRow = IssueSearchItem & IssueEditAvailability;

// selectable: checkboxes per row for a bulk action; links and actions are
// left out then, so a click on a row only toggles its checkbox.
const { selectable = false } = defineProps<{
  items: IssueSearchRow[];
  totalItems: number;
  pending: boolean;
  emphasizeFilter: (text: string) => string;
  selectable?: boolean;
}>();
const emit = defineEmits<{
  rowClick: [event: Event, item: IssueSearchItem];
  edit: [item: IssueSearchItem];
  delete: [item: IssueSearchItem];
  info: [item: IssueSearchItem];
  comments: [item: IssueSearchItem];
}>();

const page = defineModel<number>("page", { required: true });
const itemsPerPage = defineModel<number>("itemsPerPage", { required: true });
const search = defineModel<string>("search", { required: true });
const selected = defineModel<number[]>("selected", { default: () => [] });
const { loggedIn } = useUserSession();
const { getTag } = useTagsApi();
const isPrinting = useMediaQuery("print");
const headers = computed(() => {
  const columns = [
    { title: "", value: "imageUrl", sortable: false, minWidth: 150 },
    { title: "", value: "title", sortable: false },
    { title: "", value: "category", sortable: false, width: "20em" },
  ];
  if (loggedIn.value && !selectable) {
    columns.push({
      title: "Acties",
      value: "actions",
      sortable: false,
      width: "180px",
    });
  }
  return columns;
});

const filterQuery = useFilterQuery();
function issueURL(item: IssueSearchItem) {
  return { path: `/kaart/${item.slug || item.id}`, query: filterQuery.value };
}

const linkComponent = computed(() => (selectable ? "div" : NuxtLink));
function linkAttrs(item: IssueSearchItem) {
  return selectable ? {} : { to: issueURL(item) };
}

function onRowClick(event: Event, { item }: { item: IssueSearchItem }) {
  emit("rowClick", event, item);
}
</script>

<style>
.thumbnail {
  display: block;
  margin: 0.5rem auto;
  text-align: center;
}

.category-grid {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 4px 0;
}

.issue-actions {
  display: grid;
  grid-template-columns: repeat(4, 40px);
  align-items: center;
  gap: 4px;
}
</style>
