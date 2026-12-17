<script setup lang="ts">
import type { TAttachmentSheetTarget } from "@/types";

const target = defineModel<TAttachmentSheetTarget>("target");

const isOpen = computed({
  get: () => target.value != null,
  set: (value) => {
    if (!value) {
      target.value = undefined;
    }
  },
});
</script>

<template>
  <UiBottomSheet v-model:open="isOpen" :title="target?.title ?? 'Attachments'">
    <AttachmentPanel v-if="target != null" :key="`${target.recordType}-${target.recordId}`" :record-type="target.recordType" :record-id="target.recordId" />
  </UiBottomSheet>
</template>
