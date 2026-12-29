<template>
  <div
    class="category-indicator"
    :style="{
      height: size + 'px',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '4px',
    }"
  >
    <template v-if="category?.icon">
      <!-- Show circular icon like on the map -->
      <div
        class="icon-circle"
        :style="{
          width: size + 'px',
          height: size + 'px',
          backgroundColor: category.color || '#2196F3',
          borderRadius: '50%',
          border: '1px solid rgba(0, 0, 0, 0.12)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
        }"
      >
        <AppIcon
          :icon="category.icon"
          :color="getContrastColor(category.color || '#2196F3')"
          :size="Math.round(size * 0.6)"
        />
      </div>
      <!-- Line/polygon indicator -->
      <v-icon
        icon="mdi-chart-line-variant"
        :color="category.color"
        :size="size"
      />
    </template>
    <div
      v-else
      class="color-rectangle"
      :style="{
        backgroundColor: category.color,
        width: size * 2 + 4 + 'px',
        height: size + 'px',
        borderRadius: '4px',
        border: '1px solid rgba(0, 0, 0, 0.12)',
      }"
    />
  </div>
</template>

<script setup lang="ts">
import type { Category } from "~~/shared/types/Category";

interface Props {
  category: Pick<Category, "name" | "color" | "icon" | "icon_data_url"> & {
    id?: number;
  };
  size: number;
}

const { category, size } = defineProps<Props>();
</script>

<style scoped>
.category-indicator {
  flex-shrink: 0;
}
</style>
