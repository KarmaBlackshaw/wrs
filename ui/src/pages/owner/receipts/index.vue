<script setup lang="ts">
import type { TReceipt, TReceiptScope } from "@wrs/contract/receipt";

import { IconCamera } from "@/components";
import { FILTER_FIELDS_CLASS } from "@/constants/layout";
import { RECEIPT_PAGE_SIZE } from "@/constants/receipt";
import { removeFile } from "@/services/file";
import { deleteReceipt, listReceipts } from "@/services/receipt";
import { OWNER_TABS, type TRowAction, type TTableColumn } from "@/types";

definePage({ meta: { title: "Receipts", permissions: ["receipts.view"] } });

const columns: TTableColumn[] = [
  { key: "merchant", label: "Merchant", card: "title" },
  { key: "date", label: "Date" },
  { key: "belongsTo", label: "Business" },
  { key: "category", label: "Category" },
  { key: "tags", label: "Tags" },
  { key: "total", label: "Total", align: "right", card: "aside" },
];

const authStore = useAuthStore();
const tabs = usePermittedTabs(OWNER_TABS.RECEIPTS);
const canManageReceipts = computed(() => authStore.hasPermission("receipts.manage"));
const optionStore = useReceiptOptionStore();
const { businessOptions, categoryOptions, tagOptions } = storeToRefs(optionStore);
const { confirm } = useConfirm();
const fileDownload = useFileDownload();
const toast = useToast();

const q = useRouteQuery("q", "");
const scope = useRouteQuery<TReceiptScope>("scope", "all", { mode: "push" });
const businessId = useRouteQuery("businessId", "", { mode: "push" });
const categoryId = useRouteQuery("categoryId", "", { mode: "push" });
const tagId = useRouteQuery("tagId", "", { mode: "push" });
const { from, to } = useDateRangeQuery();
const { page, resetPageOn, clampTo } = usePageQuery();

resetPageOn([q, scope, businessId, categoryId, tagId, from, to]);

watch(scope, (value) => {
  if (value === "personal") {
    businessId.value = "";
  }
});

const filters = computed(() => ({
  scope: scope.value,
  businessId: businessId.value || undefined,
  categoryId: categoryId.value || undefined,
  tagId: tagId.value || undefined,
  from: from.value || undefined,
  to: to.value || undefined,
}));

const { data, isLoading, error, reload } = useResource(
  (signal) => listReceipts({ ...filters.value, q: q.value || undefined, page: page.value, pageSize: RECEIPT_PAGE_SIZE }, signal),
  { watch: [q, filters, page], debounce: 300 }
);

async function deleteReceiptAndPhoto(id: string) {
  const { fileId } = await deleteReceipt(id);

  if (fileId != null) {
    await removeFile(fileId);
  }
}

const { run: runDelete, isQueued: isDeleteQueued, error: deleteError } = useAction(deleteReceiptAndPhoto);

optionStore.load();

const rows = computed(() => data.value?.items ?? []);
const businessFilterOptions = computed(() => [{ value: "", label: "Any business" }, ...businessOptions.value]);
const categoryFilterOptions = computed(() => [{ value: "", label: "Any category" }, ...categoryOptions.value]);
const tagFilterOptions = computed(() => [{ value: "", label: "Any tag" }, ...tagOptions.value]);

const isSheetOpen = ref(false);
const isReportOpen = ref(false);
const editing = ref<TReceipt>();

function openAdd() {
  editing.value = undefined;
  isSheetOpen.value = true;
}

function openEdit(row: TReceipt) {
  editing.value = row;
  isSheetOpen.value = true;
}

async function onSaved() {
  await Promise.all([reload(), optionStore.reload()]);
}

async function remove(row: TReceipt) {
  const isConfirmed = await confirm({
    title: "Delete receipt?",
    message: `${row.merchant}, ${formatMoney(row.total)} on ${formatDate(row.date)}`,
  });

  if (!isConfirmed) {
    return;
  }

  await runDelete(row.id);

  if (deleteError.value == null && !isDeleteQueued.value) {
    toast.show("Receipt deleted");
  }

  await onSaved();
}

function rowActions(row: TReceipt): TRowAction[] {
  const actions: TRowAction[] = [{ label: "Photo", onSelect: () => fileDownload.open(row.fileId) }];

  if (canManageReceipts.value) {
    actions.push({ label: "Edit", onSelect: () => openEdit(row) }, { label: "Delete", variant: "danger", onSelect: () => remove(row) });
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
      :total="data?.total"
      :is-loading="isLoading"
      :error="error?.message"
      :row-key="(row) => row.id"
      :row-label="(row) => row.merchant"
      :row-actions="rowActions"
      @retry="reload"
    >
      <template #actions>
        <UiSearchInput v-model="q" data-qa="owner-receipts-search" label="Search merchant or note" />
        <UiButton variant="secondary" data-qa="owner-receipts-report" :disabled="!data?.total" @click="isReportOpen = true">PDF report</UiButton>
        <UiButton v-if="canManageReceipts" data-qa="owner-receipts-scan" @click="openAdd">Scan receipt</UiButton>
      </template>
      <template #filters>
        <div class="flex w-full flex-col gap-3">
          <UiSegmentedControl v-model="scope" data-qa="owner-receipts-filter-scope" label="Show" :options="RECEIPT_SCOPE_OPTIONS" />
          <div :class="FILTER_FIELDS_CLASS">
            <UiSelect
              v-if="scope !== 'personal'"
              v-model="businessId"
              data-qa="owner-receipts-filter-business"
              label="Business"
              :options="businessFilterOptions"
            />
            <UiSelect v-model="categoryId" data-qa="owner-receipts-filter-category" label="Category" :options="categoryFilterOptions" />
            <UiSelect v-model="tagId" data-qa="owner-receipts-filter-tag" label="Tag" :options="tagFilterOptions" />
            <UiField v-model="from" data-qa="owner-receipts-filter-from" label="From" type="date" />
            <UiField v-model="to" data-qa="owner-receipts-filter-to" label="To" type="date" />
          </div>
        </div>
      </template>
      <template #cell-merchant="{ row }">
        <span class="block md:max-w-32">{{ row.merchant }}</span>
      </template>
      <template #cell-date="{ row }">{{ formatDate(row.date) }}</template>
      <template #cell-belongsTo="{ row }">
        <span class="block md:max-w-32">{{ row.businessName ?? "Personal" }}</span>
      </template>
      <template #cell-category="{ row }">
        <span class="block md:max-w-32">{{ row.categoryLabel ?? "Uncategorized" }}</span>
      </template>
      <template #cell-tags="{ row }">
        <div class="flex flex-wrap gap-1 md:max-w-32">
          <UiStatusPill v-for="tag in row.tags" :key="tag.id" tone="neutral">{{ tag.name }}</UiStatusPill>
        </div>
      </template>
      <template #cell-total="{ row }"><UiMoneyText :centavos="row.total" /></template>
      <template #empty>
        <UiEmptyState title="No receipts match" description="Scan a receipt or change the filters." />
      </template>
      <template #footer>
        <div v-if="data != null" class="flex items-center justify-between gap-3 px-5 py-3 text-sm">
          <span data-qa="owner-receipts-total" class="text-zinc-500">Total <UiMoneyText :centavos="data.totals.total" /></span>
          <span data-qa="owner-receipts-tax" class="text-zinc-500">Tax <UiMoneyText :centavos="data.totals.tax" /></span>
        </div>
        <UiPagination v-if="data != null" v-model:page="page" :total="data.total" :page-size="RECEIPT_PAGE_SIZE" @clamp="clampTo" />
      </template>
    </UiDataTable>

    <ReceiptSheet v-if="canManageReceipts" v-model:open="isSheetOpen" v-model:receipt="editing" @submit="onSaved" />
    <ReceiptReportSheet v-model:open="isReportOpen" :filters="filters" />
  </div>
</template>
