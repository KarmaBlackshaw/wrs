<script setup lang="ts">
import type { TAgingBucket } from "@wrs/contract/customer";
import type { TReceivable } from "@wrs/contract/receivable";

import { IconNotebook } from "@/components";
import { listReceivables } from "@/services/receivable";
import { ROUTES, type TOption, type TTableColumn } from "@/types";

type TAgingFilter = TAgingBucket | "all";

const BUCKETS = ["current", "7", "15", "30+"] as const;

definePage({ meta: { title: "Receivables", permissions: ["receivables.view"] } });

const router = useRouter();

const q = useRouteQuery<string>("q", "", { mode: "push" });
const aging = useRouteQuery<TAgingFilter>("aging", "all", { mode: "push" });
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

resetPageOn([q, aging]);

const filterQuery = computed(() => ({ q: q.value || undefined, aging: aging.value === "all" ? undefined : aging.value }));

const { data, isLoading, error, reload } = useResource((signal) => listReceivables({ ...filterQuery.value, page: page.value }, signal), {
  watch: [filterQuery, page],
});

const rows = computed(() => data.value?.items ?? []);
const totals = computed(() => data.value?.totals);

const columns: TTableColumn[] = [
  { key: "name", label: "Customer" },
  { key: "creditBalance", label: "Balance", align: "right", card: "aside" },
  { key: "creditLimit", label: "Limit", align: "right" },
  { key: "agingBucket", label: "Aging" },
  { key: "oldestUnpaidOn", label: "Oldest unpaid" },
  { key: "lastPaymentAt", label: "Last payment" },
];

const agingOptions: TOption<TAgingFilter>[] = [
  { value: "all", label: "All" },
  { value: "current", label: AGING_LABEL.current },
  { value: "7", label: AGING_LABEL["7"] },
  { value: "15", label: AGING_LABEL["15"] },
  { value: "30+", label: AGING_LABEL["30+"] },
];

const agingLabel = computed(() => (aging.value === "all" ? undefined : agingOptions.find(({ value }) => value === aging.value)?.label));

function openReceivable({ customerId }: TReceivable) {
  router.push(ROUTES.OWNER.RECEIVABLES.DETAIL(customerId));
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <div v-if="totals != null" data-qa="owner-receivables-stats" class="grid grid-cols-2 gap-3 xl:grid-cols-5">
      <UiStatCard label="Total receivable" :hint="`${totals.customers} customers`" :tone="totals.balance > 0 ? 'warn' : 'default'">
        <UiMoneyText :centavos="totals.balance" size="lg" />
      </UiStatCard>
      <UiStatCard v-for="bucket in BUCKETS" :key="bucket" :label="AGING_LABEL[bucket]" :tone="bucket === '30+' ? 'danger' : 'default'">
        <UiMoneyText :centavos="totals.buckets[bucket]" size="lg" />
      </UiStatCard>
    </div>

    <UiDataTable
      clickable
      title="Receivables"
      :icon="IconNotebook"
      :columns
      :rows
      :row-key="(row) => row.customerId"
      :row-label="(row) => row.name"
      :total="data?.total"
      :is-loading="isLoading"
      :error="error?.message"
      @retry="reload"
      @row-click="openReceivable"
    >
      <template #actions>
        <UiSearchInput v-model="search" data-qa="owner-receivables-search" label="Search customers" />
      </template>
      <template #filters>
        <UiFilterChip label="Aging" :value="agingLabel" @clear="aging = 'all'">
          <UiSegmentedControl v-model="aging" :options="agingOptions" />
        </UiFilterChip>
      </template>
      <template #cell-name="{ row }">
        <span class="block">{{ row.name }}</span>
        <span class="block text-sm whitespace-normal text-zinc-500">{{ row.phone }}</span>
      </template>
      <template #cell-creditBalance="{ row }">
        <UiMoneyText :centavos="row.creditBalance" />
      </template>
      <template #cell-creditLimit="{ row }">
        <UiMoneyText v-if="row.creditLimit != null" :centavos="row.creditLimit" />
        <template v-else>—</template>
      </template>
      <template #cell-agingBucket="{ row }">
        <UiStatusPill v-if="row.agingBucket != null" :tone="AGING_TONE[row.agingBucket]">{{ AGING_LABEL[row.agingBucket] }}</UiStatusPill>
        <template v-else>—</template>
      </template>
      <template #cell-oldestUnpaidOn="{ row }">{{ row.oldestUnpaidOn != null ? formatDate(row.oldestUnpaidOn) : "—" }}</template>
      <template #cell-lastPaymentAt="{ row }">{{ row.lastPaymentAt != null ? formatDate(row.lastPaymentAt) : "—" }}</template>
      <template #empty>
        <UiEmptyState title="No receivables match your filters" />
      </template>
      <template v-if="data != null" #footer>
        <UiPagination v-model:page="page" :total="data.total" :page-size="data.pageSize" @clamp="clampTo" />
      </template>
    </UiDataTable>
  </div>
</template>
