<template>
  <span>
    <img
      v-if="icon"
      :src="icon"
      class="source-icon"
      alt=""
      title="Icoon in het bestand"
    />
    <span
      v-else-if="color"
      class="source-color"
      :style="{ backgroundColor: color }"
      :title="`Kleur in het bestand: ${color}`"
    />
    {{ text || value || "(leeg)" }}
  </span>
</template>

<script setup lang="ts">
/** A field value from the import file, with its icon or color if known. */
const {
  value = "",
  text = "",
  icon = undefined,
  color = undefined,
} = defineProps<{
  value?: string;
  /** Shown instead of the value, e.g. "Alle objecten". */
  text?: string;
  icon?: string;
  color?: string;
}>();
</script>

<style scoped>
.source-icon {
  width: 20px;
  height: 20px;
  margin-right: 6px;
  object-fit: contain;
  vertical-align: middle;
}
.source-color {
  display: inline-block;
  width: 12px;
  height: 12px;
  margin-right: 6px;
  border-radius: 50%;
  vertical-align: middle;
  border: 1px solid rgba(0, 0, 0, 0.2);
}
</style>
