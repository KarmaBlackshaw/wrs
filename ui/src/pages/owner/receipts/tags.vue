<script setup lang="ts">
import type { TReceiptTag } from "@wrs/contract/receipt";

import { IconCamera } from "@/components";
import { createReceiptTag, deleteReceiptTag, updateReceiptTag } from "@/services/receiptTag";
import { OWNER_TABS, type TRowAction, type TTableColumn } from "@/types";

definePage({ meta: { title: "Receipt tags", permissions: ["receipts.view"] } });

const columns: TTableColumn[] = [
  { key: "name", label: "Tag", card: "title" },
  { key: "receiptCount", label: "Receipts", align: "right", card: "aside" },
];

const authStore = useAuthStore();
const tabs = usePermittedTabs(OWNER_TABS.RECEIPTS);
const canManageReceipts = computed(() => authStore.hasPermission("receipts.manage"));
const optionStore = useReceiptOptionStore();
const { options } = storeToRefs(optionStore);

const {
  isSheetOpen,
  isRunning,
  error: nameError,
  sheetTitle,
  initialName,
  openAdd,
  openEdit,
  submit,
  removeRow,
} = useReceiptNameList({
  noun: "tag",
  removeMessage: "It will be removed from every receipt that uses it.",
  create: ({ name }) => createReceiptTag({ name }),
  update: updateReceiptTag,
  remove: deleteReceiptTag,
});

const { isLoading, error, reload } = useResource(() => optionStore.reload());

function rowActions(row: TReceiptTag): TRowAction[] {
  if (!canManageReceipts.value) {
    return [];
  }

  return [
    { label: "Rename", onSelect: () => openEdit(row) },
    { label: "Delete", variant: "danger", onSelect: () => removeRow(row) },
  ];
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiDataTable
      title="Receipts"
      :icon="IconCamera"
      :tabs
      :columns="columns"
      :rows="options.tags"
      :is-loading="isLoading"
      :error="error?.message"
      :row-key="(row) => row.id"
      :row-label="(row) => row.name"
      :row-actions="rowActions"
      @retry="reload"
    >
      <template v-if="canManageReceipts" #actions>
        <UiButton data-qa="owner-receipt-tags-add" @click="openAdd()">Add tag</UiButton>
      </template>
      <template #cell-name="{ row }">{{ row.name }}</template>
      <template #cell-receiptCount="{ row }">{{ row.receiptCount }}</template>
      <template #empty>
        <UiEmptyState title="No tags yet" description="Tags let you group receipts across businesses and categories." />
      </template>
    </UiDataTable>

    <ReceiptNameSheet
      v-if="canManageReceipts"
      v-model:open="isSheetOpen"
      :title="sheetTitle"
      label="Tag name"
      :initial-name="initialName"
      :is-running="isRunning"
      :error="nameError?.message"
      @submit="submit"
    />
  </div>
</template>
