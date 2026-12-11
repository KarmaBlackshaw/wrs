<script setup lang="ts">
import type { TSupplier } from "@wrs/contract/supplier";

import { IconPackage } from "@/components";
import { listSuppliers } from "@/services/supplier";
import { OWNER_TABS, type TAttachmentSheetTarget, type TOption, type TRowAction, type TTableColumn } from "@/types";

type TShow = "active" | "all";

definePage({ meta: { title: "Suppliers", permissions: ["inventory.view"] } });

const authStore = useAuthStore();
const tabs = usePermittedTabs(OWNER_TABS.INVENTORY);
const canManageInventory = computed(() => authStore.hasPermission("inventory.manage"));

const q = useRouteQuery<string>("q", "", { mode: "push" });
const show = useRouteQuery<TShow>("show", "active", { mode: "push" });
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

resetPageOn([q, show]);

const query = computed(() => ({ q: q.value || undefined, includeInactive: show.value === "all" ? ("yes" as const) : undefined, page: page.value }));

const { data, isLoading, error, reload } = useResource((signal) => listSuppliers(query.value, signal), {
  watch: [query],
});

const rows = computed(() => data.value?.items ?? []);

const columns: TTableColumn[] = [
  { key: "name", label: "Supplier" },
  { key: "contact", label: "Contact" },
  { key: "terms", label: "Terms" },
  { key: "status", label: "Status", card: "aside" },
];

const showOptions: TOption<TShow>[] = [
  { value: "active", label: "Active" },
  { value: "all", label: "All" },
];

const showLabel = computed(() => (show.value === "all" ? "All" : undefined));

const isAddOpen = ref(false);
const editing = ref<TSupplier>();
const attachmentTarget = ref<TAttachmentSheetTarget>();

const isFormOpen = computed({
  get: () => isAddOpen.value || editing.value != null,
  set: (isOpen) => {
    if (!isOpen) {
      isAddOpen.value = false;
      editing.value = undefined;
    }
  },
});

function supplierActions(supplier: TSupplier): TRowAction[] {
  const actions: TRowAction[] = [];

  if (canManageInventory.value) {
    actions.push({ label: "Edit", onSelect: () => (editing.value = supplier) });
  }

  actions.push({
    label: "Attachments",
    onSelect: () => (attachmentTarget.value = { recordType: "supplier", recordId: supplier.id, title: `${supplier.name} attachments` }),
  });

  return actions;
}

function contactText({ contactName, phone, email }: TSupplier) {
  return [contactName, phone, email].filter((part) => part != null).join(" · ");
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiDataTable
      :row-actions="supplierActions"
      title="Inventory"
      :icon="IconPackage"
      :tabs
      :columns
      :rows
      :row-key="(row) => row.id"
      :row-label="(row) => row.name"
      :total="data?.total"
      :is-loading="isLoading"
      :error="error?.message"
      @retry="reload"
    >
      <template #actions>
        <UiSearchInput v-model="search" label="Search suppliers" data-qa="suppliers-search" />
        <UiButton v-if="canManageInventory" data-qa="suppliers-add" @click="isAddOpen = true">Add supplier</UiButton>
      </template>
      <template #filters>
        <UiFilterChip label="Show" :value="showLabel" @clear="show = 'active'">
          <UiSegmentedControl v-model="show" :options="showOptions" />
        </UiFilterChip>
      </template>
      <template #cell-contact="{ row }">{{ contactText(row) || "—" }}</template>
      <template #cell-terms="{ row }">{{ row.terms ?? "—" }}</template>
      <template #cell-status="{ row }">
        <UiStatusPill :tone="row.active ? 'ok' : 'neutral'">{{ row.active ? "Active" : "Inactive" }}</UiStatusPill>
      </template>
      <template #empty>
        <UiEmptyState title="No suppliers yet" description="Add the businesses you buy containers and supplies from." />
      </template>
      <template v-if="data != null" #footer>
        <UiPagination v-model:page="page" :total="data.total" :page-size="data.pageSize" @clamp="clampTo" />
      </template>
    </UiDataTable>

    <SupplierFormSheet v-if="canManageInventory" v-model:open="isFormOpen" :supplier="editing" @submit="reload" />

    <AttachmentSheet v-model:target="attachmentTarget" />
  </div>
</template>
