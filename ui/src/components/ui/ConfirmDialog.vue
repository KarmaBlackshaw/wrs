<script setup lang="ts">
import type { TConfirmOptions } from "@/types";

const { title, message, confirmLabel = "Confirm", variant } = defineProps<TConfirmOptions>();

const emit = defineEmits<{
  settle: [isConfirmed: boolean];
}>();

const open = ref(false);

onMounted(() => {
  open.value = true;
});
</script>

<template>
  <UiDialog :open :title @update:open="emit('settle', false)">
    <p data-qa="confirm-dialog-message" class="whitespace-pre-line">{{ message }}</p>

    <template #footer>
      <UiButton data-qa="confirm-dialog-cancel" variant="secondary" @click="emit('settle', false)">Cancel</UiButton>
      <UiButton data-qa="confirm-dialog-confirm" :variant @click="emit('settle', true)">{{ confirmLabel }}</UiButton>
    </template>
  </UiDialog>
</template>
