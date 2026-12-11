<script setup lang="ts">
import type { TReceiptListQuery } from "@wrs/contract/receipt";

const open = defineModel<boolean>("open", { default: false });

const { filters } = defineProps<{
  filters: Omit<TReceiptListQuery, "page" | "pageSize" | "q">;
}>();

const { file, isBuilding, loaded, count, canShare, download, share } = useReceiptReport({ open, filters: computed(() => filters) });

const sizeLabel = computed(() => (file.value ? `${(file.value.size / 1024 / 1024).toFixed(1)} MB` : ""));
</script>

<template>
  <UiBottomSheet v-model:open="open" data-qa="receipt-report-sheet" title="Receipt report">
    <div class="flex flex-col gap-3">
      <p v-if="isBuilding" data-qa="receipt-report-status" class="text-sm text-zinc-600">
        Building the PDF<template v-if="count > 0">, {{ loaded }} of {{ count }} photos</template>…
      </p>
      <template v-else-if="file">
        <p data-qa="receipt-report-status" class="text-sm text-emerald-700">Ready to send: {{ file.name }} ({{ sizeLabel }})</p>
        <p class="text-sm text-zinc-500">The PDF has a summary, a receipts table and one photo page per receipt.</p>
      </template>
    </div>

    <template #footer>
      <div class="flex items-center justify-end gap-2">
        <UiButton v-if="canShare" variant="secondary" data-qa="receipt-report-share" :disabled="!file" @click="share">Share</UiButton>
        <UiButton data-qa="receipt-report-download" :disabled="!file" :loading="isBuilding" @click="download">Download PDF</UiButton>
      </div>
    </template>
  </UiBottomSheet>
</template>
