<script setup lang="ts">
import { IconCashRegister, IconPackage } from "@/components";
import { getDailyClosingReport } from "@/services/dailyReport";
import { ROUTES, type TReportPdfSpec } from "@/types";

definePage({ meta: { title: "Daily closing report", permissions: ["reports.view"] } });

const today = todayIso();
const selectedDate = useRouteQuery("day", today, { mode: "push" });
const pdf = useReportPdf();

const {
  data: report,
  isLoading,
  error,
  reload,
} = useResource((signal) => getDailyClosingReport({ date: selectedDate.value || undefined }, signal), { watch: selectedDate });

const hasReport = computed(() => report.value != null && !isLoading.value);

const pdfSpec = computed<TReportPdfSpec | undefined>(() => {
  if (report.value == null) {
    return undefined;
  }

  return {
    title: "Daily closing report",
    subtitle: formatDate(report.value.date),
    orientation: "landscape",
    sections: buildDailyClosingPdfSections(report.value),
  };
});

const sessionColumns = [
  { key: "cashierName", label: "Cashier" },
  { key: "openedAt", label: "Opened" },
  { key: "closedAt", label: "Closed" },
  { key: "openingCash", label: "Opening cash", align: "right" as const },
  { key: "sales", label: "Sales", align: "right" as const },
  { key: "collections", label: "Collections", align: "right" as const },
  { key: "drawerExpenses", label: "Drawer expenses", align: "right" as const },
  { key: "expectedCash", label: "Expected", align: "right" as const },
  { key: "countedCash", label: "Counted", align: "right" as const },
  { key: "variance", label: "Variance" },
  { key: "containersOut", label: "Out", align: "right" as const },
  { key: "containersIn", label: "In", align: "right" as const },
];

const containerColumns = [
  { key: "containerType", label: "Type" },
  { key: "openingFull", label: "Opening full", align: "right" as const },
  { key: "openingEmpty", label: "Opening empty", align: "right" as const },
  { key: "out", label: "Out", align: "right" as const },
  { key: "in", label: "In", align: "right" as const },
  { key: "closingFull", label: "Closing full", align: "right" as const },
  { key: "closingEmpty", label: "Closing empty", align: "right" as const },
];

function downloadPdf() {
  if (pdfSpec.value != null) {
    pdf.download({ spec: pdfSpec.value, filename: `daily-closing-${selectedDate.value || today}.pdf` });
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
    <UiPageHeader title="Daily closing report" :subtitle="report ? formatDate(report.date) : undefined" :back="ROUTES.OWNER.REPORTS" />

    <ReportDayToolbar
      v-model:date="selectedDate"
      :max="today"
      :is-disabled="!hasReport"
      :is-busy="pdf.isBusy.value"
      @download="downloadPdf"
      @print="printPdf"
    />

    <UiEmptyState v-if="error != null" title="Couldn't load" :description="error.message">
      <template #action><UiButton variant="secondary" data-qa="daily-closing-retry" @click="reload">Retry</UiButton></template>
    </UiEmptyState>
    <div v-else-if="report == null" data-qa="daily-closing-loading" class="flex flex-col gap-3">
      <div v-for="n in 3" :key="n" class="h-20 animate-pulse rounded-xl bg-zinc-100 motion-reduce:animate-none"></div>
    </div>
    <template v-else>
      <div data-qa="daily-closing-station" class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4" :class="{ 'opacity-60': isLoading }">
        <UiStatCard
          data-qa="daily-closing-opening-cash"
          label="Opening cash"
          :hint="`${report.station.sessions} drawer sessions, ${report.station.openSessions} still open`"
        >
          <UiMoneyText :centavos="report.station.openingCash" size="lg" />
        </UiStatCard>
        <UiStatCard data-qa="daily-closing-walk-in-sales" label="Walk-in sales" :hint="`Cash ${formatMoney(report.station.walkInSales.cash)}`">
          <UiMoneyText :centavos="report.station.walkInSales.total" size="lg" />
        </UiStatCard>
        <UiStatCard data-qa="daily-closing-delivery-sales" label="Delivery sales" :hint="`Cash ${formatMoney(report.station.deliverySales.cash)}`">
          <UiMoneyText :centavos="report.station.deliverySales.total" size="lg" />
        </UiStatCard>
        <UiStatCard
          data-qa="daily-closing-collections"
          label="Collections"
          :hint="`${report.station.collections.count} payments, outside the drawer ${formatMoney(report.station.ownerCollections.total)}`"
        >
          <UiMoneyText :centavos="report.station.collections.total" size="lg" />
        </UiStatCard>
        <UiStatCard data-qa="daily-closing-drawer-expenses" label="Drawer expenses" :hint="`Owner expenses ${formatMoney(report.station.ownerExpenses)}`">
          <UiMoneyText :centavos="report.station.drawerExpenses" size="lg" />
        </UiStatCard>
        <UiStatCard data-qa="daily-closing-expected-cash" label="Expected cash">
          <UiMoneyText :centavos="report.station.expectedCash" size="lg" />
        </UiStatCard>
        <UiStatCard data-qa="daily-closing-counted-cash" label="Counted cash" hint="Closed sessions">
          <UiMoneyText :centavos="report.station.countedCash" size="lg" />
        </UiStatCard>
        <UiStatCard
          data-qa="daily-closing-variance"
          label="Variance"
          :tone="report.station.variance === 0 ? 'default' : 'warn'"
          :hint="`Containers out ${report.station.containersOut}, in ${report.station.containersIn}`"
        >
          <UiMoneyText :centavos="report.station.variance" size="lg" :tone="report.station.variance === 0 ? 'default' : 'warn'" />
        </UiStatCard>
      </div>

      <UiDataTable
        data-qa="daily-closing-sessions"
        title="Drawer sessions"
        :icon="IconCashRegister"
        :columns="sessionColumns"
        :rows="report.sessions"
        :row-key="(row) => row.id"
        :class="{ 'opacity-60': isLoading }"
      >
        <template #cell-openedAt="{ row }">{{ formatTime(row.openedAt) }}</template>
        <template #cell-closedAt="{ row }">
          <UiStatusPill v-if="row.closedAt == null" tone="info">Open</UiStatusPill>
          <template v-else>{{ formatTime(row.closedAt) }}</template>
        </template>
        <template #cell-openingCash="{ row }"><UiMoneyText :centavos="row.openingCash" size="sm" /></template>
        <template #cell-sales="{ row }"><UiMoneyText :centavos="row.walkInSales.total" size="sm" /></template>
        <template #cell-collections="{ row }"><UiMoneyText :centavos="row.collections.total" size="sm" /></template>
        <template #cell-drawerExpenses="{ row }"><UiMoneyText :centavos="row.drawerExpenses" size="sm" /></template>
        <template #cell-expectedCash="{ row }"><UiMoneyText :centavos="row.expectedCash" size="sm" /></template>
        <template #cell-countedCash="{ row }">
          <UiMoneyText v-if="row.countedCash != null" :centavos="row.countedCash" size="sm" />
          <template v-else>-</template>
        </template>
        <template #cell-variance="{ row }">
          <UiVariancePill v-if="row.variance != null" :value="row.variance" is-money />
          <template v-else>-</template>
        </template>
        <template #empty><UiEmptyState title="No drawer sessions on this day" /></template>
      </UiDataTable>

      <UiDataTable
        data-qa="daily-closing-containers"
        title="Containers"
        :icon="IconPackage"
        :columns="containerColumns"
        :rows="report.containers"
        :row-key="(row) => row.containerType"
        :class="{ 'opacity-60': isLoading }"
      >
        <template #empty><UiEmptyState title="No container types" /></template>
      </UiDataTable>
    </template>
  </div>
</template>
