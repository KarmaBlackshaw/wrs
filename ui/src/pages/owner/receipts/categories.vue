<script setup lang="ts">
import { IconCamera } from "@/components";
import { createReceiptCategory, deleteReceiptCategory, updateReceiptCategory } from "@/services/receiptCategory";
import { OWNER_TABS, type TRowAction, type TTableColumn } from "@/types";

definePage({ meta: { title: "Receipt categories", permissions: ["receipts.view"] } });

type TCategoryRow = { id: string; name: string; receiptCount: number; parentId: string | null };

const columns: TTableColumn[] = [
  { key: "name", label: "Category", card: "title" },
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
  noun: "category",
  removeMessage: "Its subcategories are deleted too, and its receipts become uncategorized.",
  create: createReceiptCategory,
  update: updateReceiptCategory,
  remove: deleteReceiptCategory,
});

const { isLoading, error, reload } = useResource(() => optionStore.reload());

const rows = computed<TCategoryRow[]>(() =>
  options.value.categories.flatMap(({ id, name, receiptCount, children }) => [
    { id, name, receiptCount, parentId: null },
    ...children.map((child) => ({ id: child.id, name: child.name, receiptCount: child.receiptCount, parentId: id })),
  ])
);

function rowActions(row: TCategoryRow): TRowAction[] {
  if (!canManageReceipts.value) {
    return [];
  }

  const actions: TRowAction[] = [
    { label: "Rename", onSelect: () => openEdit(row) },
    { label: "Delete", variant: "danger", onSelect: () => removeRow(row) },
  ];

  if (row.parentId == null) {
    actions.unshift({ label: "Add subcategory", onSelect: () => openAdd(row.id) });
  }

  return actions;
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiDataTable
      title="Receipts"
      :icon="IconCamera"
      :tabs
      :columns="columns"
      :rows="rows"
      :is-loading="isLoading"
      :error="error?.message"
      :row-key="(row) => row.id"
      :row-label="(row) => row.name"
      :row-actions="rowActions"
      @retry="reload"
    >
      <template v-if="canManageReceipts" #actions>
        <UiButton data-qa="owner-receipt-categories-add" @click="openAdd()">Add category</UiButton>
      </template>
      <template #cell-name="{ row }">
        <span :class="row.parentId != null ? 'pl-4 text-zinc-600' : 'font-medium'">{{ row.name }}</span>
      </template>
      <template #cell-receiptCount="{ row }">{{ row.receiptCount }}</template>
      <template #empty>
        <UiEmptyState title="No categories yet" description="Add categories like Meals or Supplies, then subcategories under them." />
      </template>
    </UiDataTable>

    <ReceiptNameSheet
      v-if="canManageReceipts"
      v-model:open="isSheetOpen"
      :title="sheetTitle"
      label="Category name"
      :initial-name="initialName"
      :is-running="isRunning"
      :error="nameError?.message"
      @submit="submit"
    />
  </div>
</template>
