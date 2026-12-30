// Testcategorie en Vuetify-stubs voor de tests van de categoriecomponenten.
import { defineComponent } from "vue";
import type { Category } from "../../shared/types/Category";
import { Field, Slot, uiStubs } from "./ui";

/** Categorie die door één onderwerp ("Crossing") wordt gebruikt. */
export const usedCategory = {
  id: 1,
  name: "Routes",
  description: "Safe routes",
  color: "#123456",
  icon: "mdi-bike",
} as Category;

const Tooltip = defineComponent({
  props: ["text"],
  template:
    '<span :data-tooltip="text"><slot name="activator" :props="{}" /><slot /></span>',
});

export const stubs = {
  ...uiStubs,
  VTable: Slot,
  VTooltip: Tooltip,
  VIcon: Slot,
  VList: Slot,
  VListItem: Slot,
  VListItemTitle: Slot,
  VChip: Slot,
  VColorPicker: Field,
  IconSelector: Field,
  CategoryIndicator: true,
  Editor: {
    template:
      '<input type="text" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
    props: ["modelValue"],
    emits: ["update:modelValue"],
  },
};
