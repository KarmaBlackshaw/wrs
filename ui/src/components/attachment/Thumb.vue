<script setup lang="ts">
import type { TAttachment } from "@wrs/contract/attachment";

import { ATTACHMENT_PREVIEW_MIMES } from "@/constants/attachment";

const { attachment } = defineProps<{ attachment: TAttachment }>();

const emit = defineEmits<{ open: []; remove: [] }>();

const isPreviewable = computed(() => ATTACHMENT_PREVIEW_MIMES.includes(attachment.mime));

const { url } = useFilePreview(
  () => attachment.fileId,
  () => isPreviewable.value
);
</script>

<template>
  <div data-qa="attachment-thumb" class="relative flex min-w-0 flex-col gap-1.5">
    <button
      type="button"
      data-qa="attachment-thumb-open"
      class="flex aspect-square w-full items-center justify-center overflow-hidden rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-500 hover:border-zinc-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
      @click="emit('open')"
    >
      <img v-if="url != null" data-qa="attachment-thumb-image" :src="url" :alt="attachment.originalName" class="size-full object-cover" />
      <IconFilePdf v-else-if="attachment.mime === 'application/pdf'" class="size-8" />
      <IconFile v-else class="size-8" />
    </button>
    <button
      v-if="attachment.canRemove"
      type="button"
      data-qa="attachment-thumb-remove"
      class="absolute top-1 right-1 flex size-7 items-center justify-center rounded-full bg-white/90 text-zinc-700 shadow-xs hover:bg-white hover:text-red-700 focus-visible:outline-2 focus-visible:outline-brand-600"
      @click="emit('remove')"
    >
      <IconX class="size-4" />
    </button>
    <div class="min-w-0">
      <p data-qa="attachment-thumb-name" class="truncate text-sm font-medium text-zinc-900">{{ attachment.originalName }}</p>
      <p data-qa="attachment-thumb-meta" class="truncate text-xs text-zinc-500">{{ attachment.createdByName }} · {{ formatDate(attachment.createdAt) }}</p>
    </div>
  </div>
</template>
