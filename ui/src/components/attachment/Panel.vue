<script setup lang="ts">
import type { TAttachmentRecordType } from "@wrs/contract/attachment";

import { ATTACHMENT_ACCEPT, ATTACHMENT_PHOTO_ACCEPT } from "@/constants/attachment";

const { recordType, recordId } = defineProps<{
  recordType: TAttachmentRecordType;
  recordId: string;
}>();

const fileDownload = useFileDownload();

const { items, canAdd, isLoading, error, reload, isAttaching, isRemoving, addFiles, remove } = useAttachments(() => ({ recordType, recordId }));
</script>

<template>
  <div data-qa="attachment-panel" class="flex flex-col gap-3">
    <div v-if="canAdd" class="flex flex-wrap gap-2">
      <UiFileButton data-qa="attachment-panel-take-photo" :accept="ATTACHMENT_PHOTO_ACCEPT" capture="environment" :loading="isAttaching" @pick="addFiles">
        <IconCamera class="size-4" />
        Take photo
      </UiFileButton>
      <UiFileButton data-qa="attachment-panel-choose-file" :accept="ATTACHMENT_ACCEPT" is-multiple :loading="isAttaching" @pick="addFiles">
        <IconPaperclip class="size-4" />
        Choose file
      </UiFileButton>
    </div>
    <UiEmptyState v-if="error != null" title="Couldn't load attachments" :description="error.message">
      <template #action>
        <UiButton variant="secondary" data-qa="attachment-panel-retry" @click="reload">Retry</UiButton>
      </template>
    </UiEmptyState>
    <p v-else-if="isLoading && items.length === 0" data-qa="attachment-panel-loading" class="text-sm text-zinc-500">Loading attachments…</p>
    <UiEmptyState v-else-if="items.length === 0" title="No attachments yet" />
    <div v-else data-qa="attachment-panel-list" class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" :class="{ 'opacity-60': isRemoving }">
      <AttachmentThumb v-for="item in items" :key="item.id" :attachment="item" @open="fileDownload.open(item.fileId)" @remove="remove(item)" />
    </div>
  </div>
</template>
