<script setup lang="ts">
import { IconClipboardText } from "@/components";
import { getDailySalesReport } from "@/services/dailyReport";
import { ROUTES, type TReportPdfSpec } from "@/types";

definePage({ meta: { title: "Daily sales report", permissions: ["reports.view"] } });

const today = todayIso();
const selectedDate = useRouteQuery("day", today, { mode: "push" });
const pdf = useReportPdf();

const {
  data: report,
  isLoading,
  error,
  reload,
} = useResource((signal) => getDailySalesReport({ date: selectedDate.value || undefined }, signal), { watch: selectedDate });

const hasReport = computed(() => report.value != null && !isLoading.value);

const pdfSpec = computed<TReportPdfSpec | undefined>(() => {
  if (report.value == null) {
    return undefined;
  }

  return {
    title: "Daily sales report",
    subtitle: formatDate(report.value.date),
    orientation: "portrait",
    sections: buildDailySalesPdfSections(report.value),
  };
});

const channelColumns = [
  { key: "channel", label: "Channel" },
  { key: "transactions", label: "Transactions", align: "right" as const },
  { key: "units", label: "Units", align: "right" as const },
  { key: "amount", label: "Amount", align: "right" as const },
];

const paymentColumns = [
  { key: "paymentType", label: "Method" },
  { key: "transactions", label: "Transactions", align: "right" as const },
  { key: "amount", label: "Amount", align: "right" as const },
];

const productColumns = [
  { key: "name", label: "Product" },
  { key: "walkInQty", label: "Walk-in qty", align: "right" as const },
  { key: "deliveryQty", label: "Delivery qty", align: "right" as const },
  { key: "qty", label: "Total qty", align: "right" as const },
  { key: "walkInAmount", label: "Walk-in", align: "right" as const },
  { key: "deliveryAmount", label: "Delivery", align: "right" as const },
  { key: "amount", label: "Amount", align: "right" as const },
];

const cashierColumns = [
  { key: "name", label: "Cashier" },
  { key: "transactions", label: "Transactions", align: "right" as const },
  { key: "units", label: "Units", align: "right" as const },
  { key: "amount", label: "Amount", align: "right" as const },
];

const riderColumns = cashierColumns.map((column) => (column.key === "name" ? { ...column, label: "Rider" } : column));

function downloadPdf() {
  if (pdfSpec.value != null) {
    pdf.download({ spec: pdfSpec.value, filename: `daily-sales-${selectedDate.value || today}.pdf` });
  }
}

function printPdf() {
  if (pdfSpec.value != null) {
    pdf.print(pdfSpec.value);
  }
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiPageHeader title="Daily sales report" :subtitle="report ? formatDate(report.date) : undefined" :back="ROUTES.OWNER.REPORTS" />

    <ReportDayToolbar
      v-model:date="selectedDate"
      :max="today"
      :is-disabled="!hasReport"
      :is-busy="pdf.isBusy.value"
      @download="downloadPdf"
      @print="printPdf"
    />

    <UiEmptyState v-if="error != null" title="Couldn't load" :description="error.message">
      <template #action><UiButton variant="secondary" data-qa="daily-sales-retry" @click="reload">Retry</UiButton></template>
    </UiEmptyState>
    <div v-else-if="report == null" data-qa="daily-sales-loading" class="flex flex-col gap-3">
      <div v-for="n in 3" :key="n" class="h-20 animate-pulse rounded-xl bg-zinc-100 motion-reduce:animate-none"></div>
    </div>
    <template v-else>
      <div data-qa="daily-sales-totals" class="grid grid-cols-1 gap-3 sm:grid-cols-3" :class="{ 'opacity-60': isLoading }">
        <UiStatCard data-qa="daily-sales-total" label="Total sales"><UiMoneyText :centavos="report.totals.amount" size="lg" /></UiStatCard>
        <UiStatCard data-qa="daily-sales-transactions" label="Transactions">{{ report.totals.transactions }}</UiStatCard>
        <UiStatCard data-qa="daily-sales-units" label="Units sold">{{ report.totals.units }}</UiStatCard>
      </div>

      <div class="grid gap-4 lg:grid-cols-2" :class="{ 'opacity-60': isLoading }">
        <UiDataTable
          data-qa="daily-sales-by-channel"
          title="By channel"
          :icon="IconClipboardText"
          :columns="channelColumns"
          :rows="report.byChannel"
          :row-key="(row) => row.channel"
        >
          <template #cell-channel="{ row }">{{ SALE_SOURCE_LABEL[row.channel] }}</template>
          <template #cell-amount="{ row }"><UiMoneyText :centavos="row.amount" size="sm" /></template>
        </UiDataTable>
        <UiDataTable
          data-qa="daily-sales-by-payment"
          title="By payment method"
          :icon="IconClipboardText"
          :columns="paymentColumns"
          :rows="report.byPayment"
          :row-key="(row) => row.paymentType"
        >
          <template #cell-paymentType="{ row }">{{ PAYMENT_LABEL[row.paymentType] }}</template>
          <template #cell-amount="{ row }"><UiMoneyText :centavos="row.amount" size="sm" /></template>
        </UiDataTable>
      </div>

      <UiDataTable
        data-qa="daily-sales-by-product"
        title="By product"
        :icon="IconClipboardText"
        :columns="productColumns"
        :rows="report.byProduct"
        :row-key="(row) => row.productId"
        :class="{ 'opacity-60': isLoading }"
      >
        <template #cell-walkInAmount="{ row }"><UiMoneyText :centavos="row.walkInAmount" size="sm" /></template>
        <template #cell-deliveryAmount="{ row }"><UiMoneyText :centavos="row.deliveryAmount" size="sm" /></template>
        <template #cell-amount="{ row }"><UiMoneyText :centavos="row.amount" size="sm" /></template>
        <template #empty><UiEmptyState title="No sales on this day" /></template>
      </UiDataTable>

      <div class="grid gap-4 lg:grid-cols-2" :class="{ 'opacity-60': isLoading }">
        <UiDataTable
          data-qa="daily-sales-by-cashier"
          title="By cashier"
          :icon="IconClipboardText"
          :columns="cashierColumns"
          :rows="report.byCashier"
          :row-key="(row) => row.employeeId"
        >
          <template #cell-amount="{ row }"><UiMoneyText :centavos="row.amount" size="sm" /></template>
          <template #empty><UiEmptyState title="No walk-in sales" /></template>
        </UiDataTable>
        <UiDataTable
          data-qa="daily-sales-by-rider"
          title="By rider"
          :icon="IconClipboardText"
          :columns="riderColumns"
          :rows="report.byRider"
          :row-key="(row) => row.employeeId"
        >
          <template #cell-amount="{ row }"><UiMoneyText :centavos="row.amount" size="sm" /></template>
          <template #empty><UiEmptyState title="No deliveries" /></template>
        </UiDataTable>
      </div>
    </template>
  </div>
</template>
