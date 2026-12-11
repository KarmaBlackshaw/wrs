<script setup lang="ts">
import type { TReceiptBusiness } from "@wrs/contract/receipt";

import { IconCamera } from "@/components";
import { createReceiptBusiness, deleteReceiptBusiness, updateReceiptBusiness } from "@/services/receiptBusiness";
import { OWNER_TABS, type TRowAction, type TTableColumn } from "@/types";

definePage({ meta: { title: "Receipt businesses", permissions: ["receipts.view"] } });

const columns: TTableColumn[] = [
  { key: "name", label: "Business", card: "title" },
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
  noun: "business",
  removeMessage: "A business that still has receipts can't be deleted.",
  create: ({ name }) => createReceiptBusiness({ name }),
  update: updateReceiptBusiness,
  remove: deleteReceiptBusiness,
});

const { isLoading, error, reload } = useResource(() => optionStore.reload());

function rowActions(row: TReceiptBusiness): TRowAction[] {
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
      :rows="options.businesses"
      :is-loading="isLoading"
      :error="error?.message"
      :row-key="(row) => row.id"
      :row-label="(row) => row.name"
      :row-actions="rowActions"
      @retry="reload"
    >
      <template v-if="canManageReceipts" #actions>
        <UiButton data-qa="owner-receipt-businesses-add" @click="openAdd()">Add business</UiButton>
      </template>
      <template #cell-name="{ row }">{{ row.name }}</template>
      <template #cell-receiptCount="{ row }">{{ row.receiptCount }}</template>
      <template #empty>
        <UiEmptyState title="No businesses yet" description="Add the businesses you spend for. Receipts without one count as personal." />
      </template>
    </UiDataTable>

    <ReceiptNameSheet
      v-if="canManageReceipts"
      v-model:open="isSheetOpen"
      :title="sheetTitle"
      label="Business name"
      :initial-name="initialName"
      :is-running="isRunning"
      :error="nameError?.message"
      @submit="submit"
    />
  </div>
</template>
