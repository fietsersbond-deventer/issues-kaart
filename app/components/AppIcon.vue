<template>
  <Icon
    v-if="svg || isIconify"
    :name="toIconifyName(icon)"
    :mode="svg ? 'svg' : undefined"
    :size="size"
    :style="color ? { color } : undefined"
  />
  <v-icon v-else :icon="icon" :size="size" :color="color" />
</template>

<script setup lang="ts">
import { toIconifyName } from "~/utils/toIconifyName";

const { icon, svg = false } = defineProps<{
  icon: string;
  size?: string | number;
  color?: string;
  /**
   * Draws every icon, also "mdi-name", as inline SVG. Browsers print that
   * reliably, unlike a masked background or an icon font.
   */
  svg?: boolean;
}>();

// "prefix:name" is an Iconify icon; "mdi-name" is a legacy MDI font icon
const isIconify = computed(() => icon.includes(":"));
</script>
