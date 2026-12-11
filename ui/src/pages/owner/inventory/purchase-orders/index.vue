<script setup lang="ts">
import type { TPurchaseOrder, TPurchaseOrderDetail, TPurchaseOrderStatus } from "@wrs/contract/purchaseOrder";

import { IconPackage } from "@/components";
import { listPurchaseOrders } from "@/services/purchaseOrder";
import { listSupplierOptions } from "@/services/supplier";
import { OWNER_TABS, ROUTES, type TOption, type TTableColumn } from "@/types";

type TStatusFilter = "all" | TPurchaseOrderStatus;

definePage({ meta: { title: "Purchase orders", permissions: ["inventory.view"] } });

const authStore = useAuthStore();
const router = useRouter();
const tabs = usePermittedTabs(OWNER_TABS.INVENTORY);
const canManageInventory = computed(() => authStore.hasPermission("inventory.manage"));

const q = useRouteQuery<string>("q", "", { mode: "push" });
const status = useRouteQuery<TStatusFilter>("status", "all", { mode: "push" });
const supplierId = useRouteQuery<string>("supplierId", "", { mode: "push" });
const { page, resetPageOn, clampTo } = usePageQuery();

const search = ref(q.value);

watchDebounced(
  search,
  (value) => {
    q.value = value;
  },
  { debounce: 300 }
);

watch(q, (value) => {
  search.value = value;
});

resetPageOn([q, status, supplierId]);

const filterQuery = computed(() => ({
  q: q.value || undefined,
  status: status.value === "all" ? undefined : status.value,
  supplierId: supplierId.value || undefined,
}));

const { data, isLoading, error, reload } = useResource((signal) => listPurchaseOrders({ ...filterQuery.value, page: page.value }, signal), {
  watch: [filterQuery, page],
});

const { data: suppliers } = useResource((signal) => listSupplierOptions(signal));

const rows = computed(() => data.value?.items ?? []);

const columns: TTableColumn[] = [
  { key: "number", label: "Order" },
  { key: "supplierName", label: "Supplier" },
  { key: "status", label: "Status", card: "aside" },
  { key: "expectedOn", label: "Expected" },
  { key: "total", label: "Total", align: "right" },
];

const statusOptions: TOption<TStatusFilter>[] = [{ value: "all", label: "All" }, ...PURCHASE_ORDER_STATUS_OPTIONS];

const statusLabel = computed(() => (status.value === "all" ? undefined : PURCHASE_ORDER_STATUS_LABEL[status.value]));

const supplierFilterOptions = computed(() => [
  { value: "", label: "All suppliers" },
  ...(suppliers.value ?? []).map(({ id, name }) => ({ value: id, label: name })),
]);
const supplierLabel = computed(() => suppliers.value?.find(({ id }) => id === supplierId.value)?.name);

const supplierSelection = computed({
  get: () => supplierId.value,
  set: (value: string | null) => {
    supplierId.value = value ?? "";
  },
});

const isAddOpen = ref(false);

function openPurchaseOrder({ id }: TPurchaseOrder) {
  router.push(ROUTES.OWNER.INVENTORY.PURCHASE_ORDERS.DETAIL(id));
}

function onCreated({ id }: TPurchaseOrderDetail) {
  router.push(ROUTES.OWNER.INVENTORY.PURCHASE_ORDERS.DETAIL(id));
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiDataTable
      clickable
      title="Inventory"
      :icon="IconPackage"
      :tabs
      :columns
      :rows
      :row-key="(row) => row.id"
      :row-label="(row) => row.number"
      :total="data?.total"
      :is-loading="isLoading"
      :error="error?.message"
      @retry="reload"
      @row-click="openPurchaseOrder"
    >
      <template #actions>
        <UiSearchInput v-model="search" label="Search purchase orders" data-qa="purchase-orders-search" />
        <UiButton v-if="canManageInventory" data-qa="purchase-orders-new" @click="isAddOpen = true">New purchase order</UiButton>
      </template>
      <template #filters>
        <UiFilterChip label="Status" :value="statusLabel" @clear="status = 'all'">
          <UiSegmentedControl v-model="status" :options="statusOptions" />
        </UiFilterChip>
        <UiFilterChip label="Supplier" :value="supplierLabel" @clear="supplierId = ''">
          <UiSelect v-model="supplierSelection" label="Supplier" :options="supplierFilterOptions" data-qa="purchase-orders-supplier-filter" />
        </UiFilterChip>
      </template>
      <template #cell-status="{ row }">
        <UiStatusPill :tone="PURCHASE_ORDER_STATUS_TONE[row.status]">{{ PURCHASE_ORDER_STATUS_LABEL[row.status] }}</UiStatusPill>
      </template>
      <template #cell-expectedOn="{ row }">{{ row.expectedOn != null ? formatDate(row.expectedOn) : "—" }}</template>
      <template #cell-total="{ row }">
        <UiMoneyText :centavos="row.total" />
      </template>
      <template #empty>
        <UiEmptyState title="No purchase orders match your filters" />
      </template>
      <template v-if="data != null" #footer>
        <UiPagination v-model:page="page" :total="data.total" :page-size="data.pageSize" @clamp="clampTo" />
      </template>
    </UiDataTable>

    <PurchaseOrderFormSheet v-if="canManageInventory" v-model:open="isAddOpen" @submit="onCreated" />
  </div>
</template>
