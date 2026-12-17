<script setup lang="ts">
import type { TButtonVariant } from "@/types";

defineOptions({ inheritAttrs: false });

const {
  variant = "secondary",
  isMultiple = false,
  loading = false,
  disabled = false,
} = defineProps<{
  accept?: string;
  capture?: "user" | "environment";
  variant?: TButtonVariant;
  isMultiple?: boolean;
  loading?: boolean;
  disabled?: boolean;
}>();

const emit = defineEmits<{ pick: [files: File[]] }>();

const input = useTemplateRef("input");

function onChange(event: Event) {
  const target = event.target;

  if (!(target instanceof HTMLInputElement)) {
    return;
  }

  const files = Array.from(target.files ?? []);

  target.value = "";

  if (files.length > 0) {
    emit("pick", files);
  }
}
</script>

<template>
  <UiButton v-bind="$attrs" :variant :loading :disabled @click="input?.click()">
    <slot></slot>
  </UiButton>
  <input ref="input" type="file" class="hidden" :accept :capture :multiple="isMultiple" @change="onChange" />
</template>
