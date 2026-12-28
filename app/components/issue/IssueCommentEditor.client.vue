<template>
  <div class="comment-editor">
    <Editor
      v-model="content"
      :toolbar="defaultQuillToolbar"
      :modules="defaultQuillModules"
      :placeholder="placeholder"
      street-view
      :street-view-disabled="disabled || loading"
    />

    <!-- Action buttons -->
    <div class="d-flex justify-end ga-2 mt-2">
      <v-btn
        v-if="showCancel"
        variant="text"
        :disabled="loading"
        @click="onCancel"
      >
        {{ cancelText }}
      </v-btn>
      <v-btn
        color="primary"
        variant="flat"
        :loading="loading"
        :disabled="disabled || !canSubmit"
        @click="onSubmit"
      >
        {{ submitText }}
      </v-btn>
    </div>
  </div>
</template>

<script setup lang="ts">
import Editor from "~/components/editor/Editor.vue";
import { defaultQuillToolbar, defaultQuillModules } from "~/utils/quillConfig";

interface Props {
  modelValue?: string;
  placeholder?: string;
  submitText?: string;
  cancelText?: string;
  showCancel?: boolean;
  loading?: boolean;
  disabled?: boolean;
}

const {
  cancelText = "Annuleren",
  disabled = false,
  loading = false,
  modelValue = "",
  placeholder = "Schrijf een opmerking...",
  showCancel = false,
  submitText = "Plaatsen",
} = defineProps<Props>();

const emit = defineEmits<{
  "update:modelValue": [value: string];
  submit: [value: string];
  cancel: [];
}>();

const content = computed({
  get: () => modelValue,
  set: (val: string) => emit("update:modelValue", val),
});

const { isConnected } = useConnectionStatus();

const canSubmit = computed(() => {
  return !!content.value && isConnected.value && !loading;
});

function onSubmit() {
  if (!canSubmit.value) return;
  emit("submit", content.value);
}

function onCancel() {
  emit("cancel");
}
</script>

<style scoped>
.comment-editor {
  display: flex;
  flex-direction: column;
}
</style>
