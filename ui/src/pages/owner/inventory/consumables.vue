<script setup lang="ts">
import type { TConsumable } from "@wrs/contract/consumable";

import { IconPackage } from "@/components";
import { listConsumables } from "@/services/consumable";
import { OWNER_TABS, type TRowAction } from "@/types";

definePage({ meta: { title: "Consumables", permissions: ["inventory.view"] } });

const authStore = useAuthStore();
const tabs = usePermittedTabs(OWNER_TABS.INVENTORY);
const canManageInventory = computed(() => authStore.hasPermission("inventory.manage"));
const canStockInventory = computed(() => authStore.hasPermission("inventory.manage", "inventory.stock"));

const columns = [
  { key: "name", label: "Consumable" },
  { key: "kind", label: "Kind" },
  { key: "onHand", label: "On hand", align: "right" as const },
  { key: "status", label: "Status" },
];

const { data, isLoading, error, reload } = useResource((signal) => listConsumables(signal));

const isAddOpen = ref(false);
const editing = ref<TConsumable>();
const restocking = ref<TConsumable>();
const usageSheetConsumable = ref<TConsumable>();
const stockTakeConsumable = ref<TConsumable>();
const historyConsumable = ref<TConsumable>();

const isFormOpen = computed({
  get: () => isAddOpen.value || editing.value != null,
  set: (isOpen) => {
    if (!isOpen) {
      isAddOpen.value = false;
      editing.value = undefined;
    }
  },
});

function consumableActions(consumable: TConsumable): TRowAction[] {
  const actions: TRowAction[] = [];

  if (canManageInventory.value) {
    actions.push({ label: "Edit", onSelect: () => (editing.value = consumable) });
  }

  if (canStockInventory.value) {
    actions.push({ label: "Restock", onSelect: () => (restocking.value = consumable) });
  }

  if (canManageInventory.value) {
    actions.push({ label: "Usage", onSelect: () => (usageSheetConsumable.value = consumable) });
  }

  if (canStockInventory.value) {
    actions.push({ label: "Stock-take", onSelect: () => (stockTakeConsumable.value = consumable) });
  }

  actions.push({ label: "History", onSelect: () => (historyConsumable.value = consumable) });

  return actions;
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiDataTable
      :row-actions="consumableActions"
      title="Inventory"
      :icon="IconPackage"
      :tabs
      :columns="columns"
      :rows="data ?? []"
      :is-loading="isLoading"
      :error="error?.message"
      :row-key="(row) => row.id"
      @retry="reload"
    >
      <template v-if="canManageInventory" #actions>
        <UiButton data-qa="consumables-add" @click="isAddOpen = true">Add consumable</UiButton>
      </template>
      <template #cell-name="{ row }">{{ row.name }}</template>
      <template #cell-kind="{ row }">{{ CONSUMABLE_KIND_LABEL[row.kind] }}</template>
      <template #cell-onHand="{ row }">{{ row.onHand }} {{ row.unit }}</template>
      <template #cell-status="{ row }">
        <UiStatusPill :tone="STOCK_STATUS_TONE[row.stockStatus]">{{ STOCK_STATUS_LABEL[row.stockStatus] }}</UiStatusPill>
      </template>
      <template #empty>
        <UiEmptyState title="No consumables yet" />
      </template>
    </UiDataTable>

    <ConsumableAddSheet v-if="canManageInventory" v-model:open="isFormOpen" :consumable="editing" @submit="reload" />
    <ConsumableEntryHistorySheet v-model:consumable="historyConsumable" />
    <StockRestockSheet v-if="canStockInventory" v-model:consumable="restocking" @submit="reload" />
    <ConsumableUsageSheet v-if="canManageInventory" v-model:consumable="usageSheetConsumable" @submit="reload" />
    <ConsumableStockTakeSheet v-if="canStockInventory" v-model:consumable="stockTakeConsumable" @submit="reload" />
  </div>
</template>
