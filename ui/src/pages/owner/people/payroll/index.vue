<script setup lang="ts">
import type { TPayRun } from "@wrs/contract/payroll";

import { IconIdentificationBadge } from "@/components";
import { listPayRuns } from "@/services/payRun";
import { ROUTES, OWNER_TABS, type TTableColumn } from "@/types";

definePage({ meta: { title: "Payroll", permissions: ["payroll.view"] } });

const authStore = useAuthStore();
const router = useRouter();
const tabs = usePermittedTabs(OWNER_TABS.PEOPLE);
const canManagePayroll = computed(() => authStore.hasPermission("payroll.manage"));

const { data, isLoading, error, reload } = useResource((signal) => listPayRuns(signal));

const columns: TTableColumn[] = [
  { key: "period", label: "Period" },
  { key: "frequency", label: "Frequency" },
  { key: "status", label: "Status" },
  { key: "grossTotal", label: "Gross", align: "right" },
  { key: "deductionsTotal", label: "Deductions", align: "right" },
  { key: "netTotal", label: "Net", align: "right", card: "aside" },
];

const isAddOpen = ref(false);

function openRun(run: TPayRun) {
  router.push(ROUTES.OWNER.PEOPLE.PAYROLL.RUN(run.id));
}

function runLabel({ periodStart, periodEnd }: TPayRun) {
  return `Pay run ${formatPeriod(periodStart, periodEnd)}`;
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiDataTable
      title="People"
      :icon="IconIdentificationBadge"
      :tabs
      clickable
      :columns
      :rows="data ?? []"
      :row-key="(row) => row.id"
      :row-label="runLabel"
      :is-loading="isLoading"
      :error="error?.message"
      @row-click="openRun"
      @retry="reload"
    >
      <template v-if="canManagePayroll" #actions>
        <UiButton data-qa="payroll-new-run" @click="isAddOpen = true">New run</UiButton>
      </template>
      <template #cell-period="{ row }">
        <span class="block">{{ formatPeriod(row.periodStart, row.periodEnd) }}</span>
      </template>
      <template #cell-frequency="{ row }">{{ PAY_FREQUENCY_LABEL[row.frequency] }}</template>
      <template #cell-status="{ row }">
        <UiStatusPill :tone="PAY_RUN_STATUS_TONE[row.status]">{{ PAY_RUN_STATUS_LABEL[row.status] }}</UiStatusPill>
      </template>
      <template #cell-grossTotal="{ row }">
        <UiMoneyText :centavos="row.grossTotal" />
      </template>
      <template #cell-deductionsTotal="{ row }">
        <UiMoneyText :centavos="row.deductionsTotal" tone="danger" />
      </template>
      <template #cell-netTotal="{ row }">
        <UiMoneyText :centavos="row.netTotal" />
      </template>
      <template #empty>
        <UiEmptyState title="No payroll runs yet" />
      </template>
    </UiDataTable>

    <PayrollNewRunSheet v-if="canManagePayroll" v-model:open="isAddOpen" @submit="openRun" />
  </div>
</template>
