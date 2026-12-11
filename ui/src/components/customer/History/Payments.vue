<script setup lang="ts">
import type { TPayment } from "@wrs/contract/payment";

import { listPayments } from "@/services/payment";
import type { TAttachmentSheetTarget, TRowAction, TTableColumn } from "@/types";

const { customerId } = defineProps<{ customerId: string }>();

const { page, clampTo, data, rows, isLoading, error, reload } = useCustomerHistory(
  ({ customerId, page, signal }) => listPayments({ customerId, page }, signal),
  { customerId: () => customerId, pageKey: "paymentsPage" }
);

const columns: TTableColumn[] = [
  { key: "date", label: "Date" },
  { key: "amount", label: "Amount", card: "aside" },
  { key: "method", label: "Method", card: "title" },
  { key: "by", label: "Collected by" },
  { key: "status", label: "Status" },
];
const attachmentTarget = ref<TAttachmentSheetTarget>();

function paymentActions(row: TPayment): TRowAction[] {
  return [
    {
      label: "Attachments",
      onSelect: () => (attachmentTarget.value = { recordType: "payment", recordId: row.id, title: `Payment ${formatDateTime(row.createdAt)} attachments` }),
    },
  ];
}
</script>

<template>
  <UiDataTable
    title="Payment history"
    :columns="columns"
    :rows="rows"
    :row-key="(row) => row.id"
    :row-actions="paymentActions"
    :total="data?.total"
    :is-loading="isLoading"
    :error="error?.message"
    @retry="reload"
  >
    <template #cell-date="{ row }">{{ formatDateTime(row.createdAt) }}</template>
    <template #cell-amount="{ row }"><UiMoneyText :centavos="row.amount" /></template>
    <template #cell-method="{ row }">{{ PAYMENT_METHOD_LABEL[row.method] }}</template>
    <template #cell-by="{ row }">{{ row.byName }}</template>
    <template #cell-status="{ row }">
      <UiStatusPill :tone="row.voidedAt != null ? 'danger' : 'ok'">{{ row.voidedAt != null ? "Voided" : "Paid" }}</UiStatusPill>
    </template>
    <template #empty>
      <UiEmptyState title="No payments yet" />
    </template>
    <template v-if="data != null" #footer>
      <UiPagination v-model:page="page" :total="data.total" :page-size="data.pageSize" @clamp="clampTo" />
    </template>
  </UiDataTable>

  <AttachmentSheet v-model:target="attachmentTarget" />
</template>
