<script setup lang="ts">
import type { TLedgerEntry } from "@wrs/contract/receivable";

import { IconNotebook } from "@/components";
import { getCustomerLedger } from "@/services/receivable";
import { ACTION_GRID_CLASS } from "@/constants/layout";
import { ROUTES, type TAttachmentSheetTarget, type TRowAction, type TTableColumn } from "@/types";

const BUCKETS = ["current", "7", "15", "30+"] as const;

definePage({ meta: { title: "Customer ledger", permissions: ["receivables.view"] } });

const authStore = useAuthStore();
const route = useRoute("/owner/receivables/[id]");
const { page, clampTo } = usePageQuery();

const canManageReceivables = computed(() => authStore.hasPermission("receivables.manage"));

const { data, isLoading, error, reload } = useResource((signal) => getCustomerLedger({ id: route.params.id, query: { page: page.value } }, signal), {
  watch: [() => route.params.id, page],
});

const isNotFound = computed(() => error.value?.code === "not_found");
const summary = computed(() => data.value?.summary);
const rows = computed(() => data.value?.items ?? []);

const isPaymentOpen = ref(false);
const isAdjustmentOpen = ref(false);
const isStatementOpen = ref(false);
const attachmentTarget = ref<TAttachmentSheetTarget>();

const columns: TTableColumn[] = [
  { key: "occurredAt", label: "Date" },
  { key: "kind", label: "Type", card: "title" },
  { key: "description", label: "Description" },
  { key: "charge", label: "Charge", align: "right" },
  { key: "credit", label: "Credit", align: "right" },
  { key: "openAmount", label: "Open", align: "right" },
  { key: "balance", label: "Balance", align: "right", card: "aside" },
];

const kindTone = { charge: "warn", payment: "ok", adjustment: "neutral" } as const;

function entryTone({ kind }: TLedgerEntry) {
  return kindTone[kind];
}

function entryActions(entry: TLedgerEntry): TRowAction[] {
  return [
    {
      label: "Attachments",
      onSelect: () =>
        (attachmentTarget.value = {
          recordType: LEDGER_ATTACHMENT_RECORD_TYPE[entry.refType],
          recordId: entry.id,
          title: `${LEDGER_KIND_LABEL[entry.kind]} attachments`,
        }),
    },
  ];
}
</script>

<template>
  <UiEmptyState v-if="isNotFound" title="Customer not found">
    <template #action>
      <UiButton :to="ROUTES.OWNER.RECEIVABLES.INDEX" variant="secondary" data-qa="owner-receivable-back">Back to receivables</UiButton>
    </template>
  </UiEmptyState>
  <UiEmptyState v-else-if="error != null && summary == null" title="Couldn't load" :description="error.message">
    <template #action>
      <UiButton variant="secondary" data-qa="owner-receivable-retry" @click="reload">Retry</UiButton>
    </template>
  </UiEmptyState>
  <div v-else-if="summary != null" class="flex flex-col gap-4">
    <UiPageHeader :title="summary.name" :subtitle="summary.phone" :back="ROUTES.OWNER.RECEIVABLES.INDEX">
      <template #actions>
        <div :class="ACTION_GRID_CLASS">
          <UiButton v-if="canManageReceivables" data-qa="owner-receivable-record-payment" :disabled="summary.creditBalance <= 0" @click="isPaymentOpen = true"
            >Record payment</UiButton
          >
          <UiButton v-if="canManageReceivables" data-qa="owner-receivable-add-adjustment" variant="secondary" @click="isAdjustmentOpen = true"
            >Add adjustment</UiButton
          >
          <UiButton data-qa="owner-receivable-statement" variant="secondary" @click="isStatementOpen = true">Statement</UiButton>
        </div>
      </template>
    </UiPageHeader>

    <div data-qa="owner-receivable-stats" class="grid grid-cols-2 gap-3 xl:grid-cols-5">
      <UiStatCard
        label="Balance owed"
        :hint="summary.creditLimit != null ? `Limit ${formatMoney(summary.creditLimit)}` : undefined"
        :tone="summary.creditBalance > 0 ? 'warn' : 'default'"
      >
        <UiMoneyText :centavos="summary.creditBalance" size="lg" />
        <template v-if="summary.agingBucket != null">
          <span class="ml-2 text-sm font-normal"
            ><UiStatusPill :tone="AGING_TONE[summary.agingBucket]">{{ AGING_LABEL[summary.agingBucket] }}</UiStatusPill></span
          >
        </template>
      </UiStatCard>
      <UiStatCard v-for="bucket in BUCKETS" :key="bucket" :label="AGING_LABEL[bucket]" :tone="bucket === '30+' ? 'danger' : 'default'">
        <UiMoneyText :centavos="summary.buckets[bucket]" size="lg" />
      </UiStatCard>
    </div>

    <UiDataTable
      title="Ledger"
      :icon="IconNotebook"
      :columns
      :rows
      :row-key="(row) => row.id"
      :row-actions="entryActions"
      :total="data?.total"
      :is-loading="isLoading"
      :error="error?.message"
      @retry="reload"
    >
      <template #cell-occurredAt="{ row }">{{ formatDateTime(row.occurredAt) }}</template>
      <template #cell-kind="{ row }">
        <UiStatusPill :tone="entryTone(row)">{{ LEDGER_KIND_LABEL[row.kind] }}</UiStatusPill>
      </template>
      <template #cell-charge="{ row }">
        <UiMoneyText v-if="row.charge > 0" :centavos="row.charge" />
        <template v-else>—</template>
      </template>
      <template #cell-credit="{ row }">
        <UiMoneyText v-if="row.credit > 0" :centavos="row.credit" />
        <template v-else>—</template>
      </template>
      <template #cell-openAmount="{ row }">
        <UiMoneyText v-if="row.openAmount != null" :centavos="row.openAmount" />
        <template v-else>—</template>
      </template>
      <template #cell-balance="{ row }">
        <UiMoneyText :centavos="row.balance" />
      </template>
      <template #empty>
        <UiEmptyState title="No ledger entries yet" />
      </template>
      <template v-if="data != null" #footer>
        <UiPagination v-model:page="page" :total="data.total" :page-size="data.pageSize" @clamp="clampTo" />
      </template>
    </UiDataTable>

    <ReceivablePaymentSheet
      v-if="canManageReceivables"
      v-model:open="isPaymentOpen"
      :customer-id="summary.customerId"
      :balance="summary.creditBalance"
      @submit="reload"
    />
    <ReceivableAdjustmentSheet
      v-if="canManageReceivables"
      v-model:open="isAdjustmentOpen"
      :customer-id="summary.customerId"
      :balance="summary.creditBalance"
      @submit="reload"
    />
    <ReceivableStatementSheet v-model:open="isStatementOpen" :customer-id="summary.customerId" />
    <AttachmentSheet v-model:target="attachmentTarget" />
  </div>
</template>
