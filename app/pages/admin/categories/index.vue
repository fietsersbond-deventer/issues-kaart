<template>
  <v-container>
    <v-row>
      <v-col cols="12">
        <h1 class="text-h4 mb-4">Categorieën</h1>
        <v-btn color="primary" @click="dialog = true">
          Voeg Categorie toe
        </v-btn>
      </v-col>
    </v-row>

    <v-row>
      <v-col cols="12">
        <CategoryTable
          :categories="categories || []"
          :usage="categoryUsage"
          @edit="editItem"
          @delete="confirmDelete"
        />
      </v-col>
    </v-row>

    <CategoryDialog v-model="dialog" :category="editedCategory" @save="save" />

    <CategoryDeleteDialog
      v-model="dialogDelete"
      :category="itemToDelete"
      :error="deleteError"
      :usage="categoryUsage"
      @confirm="deleteItem"
    />
  </v-container>
</template>

<script setup lang="ts">
import type { Category } from "~~/shared/types/Category";
import type { CategoryUsage } from "~/composables/useCategories";

useTitle("Categorieën");

const categoriesStore = useCategories();
const { getUsage, create, update, remove } = categoriesStore;
const { categories } = storeToRefs(categoriesStore);
const categoryUsage = ref<CategoryUsage>({});
const dialog = ref(false);
const dialogDelete = ref(false);
const itemToDelete = ref<Category | null>(null);
const deleteError = ref<string>("");
const editedCategory = ref<Category | undefined>();

onMounted(async () => {
  categoryUsage.value = await getUsage();
});

function editItem(item: Category) {
  editedCategory.value = item;
  dialog.value = true;
}

function confirmDelete(item: Category) {
  deleteError.value = "";
  itemToDelete.value = item;
  dialogDelete.value = true;
}

async function deleteItem() {
  if (!itemToDelete.value?.id) return;

  try {
    await remove(itemToDelete.value.id);
    if (categories.value) {
      categories.value = categories.value.filter(
        (item) => item.id !== itemToDelete.value?.id,
      );
    }
    dialogDelete.value = false;
    deleteError.value = "";
    itemToDelete.value = null;
  } catch (error: unknown) {
    const e = error as { data?: { message?: string } };
    deleteError.value =
      e.data?.message || "Het verwijderen van de categorie is mislukt";
  }
}

async function save(
  categoryItem: Pick<Category, "name" | "description" | "color"> & {
    icon?: string;
    icon_data_url?: string;
  },
) {
  try {
    if (editedCategory.value) {
      // Updating
      // undefined valt weg uit de JSON; alleen null wist een weggehaald icoon.
      await update(editedCategory.value.id, {
        ...categoryItem,
        icon: categoryItem.icon ?? null,
        icon_data_url: categoryItem.icon_data_url ?? null,
      });
    } else {
      // Creating
      await create(categoryItem);
    }
    dialog.value = false;
    editedCategory.value = undefined;
  } catch (error) {
    console.error("Failed to save category:", error);
  }
}
</script>
