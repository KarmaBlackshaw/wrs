<script setup lang="ts">
import type { TExpense } from "@wrs/contract/expense";
import { ACTION_GRID_CLASS } from "@/constants/layout";
import { getCurrentDrawer } from "@/services/drawer";
import { ROUTES, type TTableColumn } from "@/types";

definePage({ meta: { title: "Drawer", permissions: ["sales.counter"] } });

const authStore = useAuthStore();
const canCollect = computed(() => authStore.hasPermission("receivables.collect"));
const canRecordExpense = computed(() => authStore.hasPermission("expenses.manage", "expenses.record"));

const expenseColumns: TTableColumn[] = [
  { key: "categoryName", label: "Category" },
  { key: "note", label: "Note" },
  { key: "amount", label: "Amount", align: "right", card: "aside" },
];

const { data: drawer, isLoading, error, reload } = useResource(getCurrentDrawer);

const openSheetOpen = ref(false);
const expenseSheetOpen = ref(false);
const closeSheetOpen = ref(false);

const isOpen = computed(() => drawer.value != null);
const subtitle = computed(() => (drawer.value != null ? `Opened ${formatDateTime(drawer.value.session.openedAt)}` : "Drawer is closed"));
const isDrawerReady = computed(() => drawer.value !== undefined);

const stats = computed(() => {
  const breakdown = drawer.value?.breakdown;

  if (breakdown == null) {
    return [];
  }

  return [
    { label: "Opening cash", centavos: breakdown.opening },
    { label: "Walk-in cash", centavos: breakdown.cashWalkIns },
    { label: "Deposits", centavos: breakdown.cashDeposits },
    { label: "Collections", centavos: breakdown.cashPayments },
    { label: "Rider remittances", centavos: breakdown.riderRemittances },
    { label: "Drawer expenses", centavos: breakdown.drawerExpenses, tone: "warn" as const },
    { label: "Deposit refunds", centavos: breakdown.depositRefunds, tone: "warn" as const },
    { label: "Void refunds", centavos: breakdown.voidRefunds, tone: "warn" as const },
    { label: "Expected cash", centavos: breakdown.expected },
  ];
});

function expenseKey(expense: TExpense) {
  return expense.id;
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiPageHeader title="Drawer session" :subtitle="subtitle">
      <template #actions>
        <template v-if="isDrawerReady">
          <UiStatusPill data-qa="drawer-status" :tone="isOpen ? 'ok' : 'neutral'">{{ isOpen ? "Open" : "Closed" }}</UiStatusPill>
          <div v-if="isOpen" :class="ACTION_GRID_CLASS">
            <UiButton v-if="canCollect" variant="secondary" :to="ROUTES.CASHIER.COLLECT" data-qa="cashier-drawer-collect">Collect payment</UiButton>
            <UiButton variant="secondary" :to="ROUTES.CASHIER.RETURN_CONTAINER" data-qa="cashier-drawer-return-container">Return container</UiButton>
            <UiButton v-if="canRecordExpense" variant="secondary" data-qa="cashier-drawer-record-expense" @click="expenseSheetOpen = true"
              >Record expense</UiButton
            >
            <UiButton data-qa="cashier-drawer-close" @click="closeSheetOpen = true">Close with count</UiButton>
          </div>
        </template>
      </template>
    </UiPageHeader>

    <UiEmptyState v-if="error != null" data-qa="drawer-error" title="Couldn't load" :description="error.message">
      <template #action>
        <UiButton data-qa="drawer-retry" variant="secondary" @click="reload">Retry</UiButton>
      </template>
    </UiEmptyState>

    <template v-else-if="drawer != null">
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5" data-qa="cashier-drawer-stats">
        <UiStatCard v-for="stat in stats" :key="stat.label" :data-qa="`drawer-stat-${stat.label}`" :label="stat.label" :tone="stat.tone">
          <UiMoneyText :centavos="stat.centavos" size="lg" :tone="stat.tone" />
        </UiStatCard>
      </div>

      <UiDataTable
        data-qa="drawer-expenses"
        title="Drawer expenses this session"
        :columns="expenseColumns"
        :rows="drawer.expenses"
        :row-key="expenseKey"
        :is-loading="isLoading"
      >
        <template #cell-amount="{ row }">
          <UiMoneyText :centavos="row.amount" />
        </template>
        <template #empty>
          <p class="p-4 text-base text-zinc-500">None recorded yet.</p>
        </template>
      </UiDataTable>
    </template>

    <UiEmptyState
      v-else-if="drawer === null"
      data-qa="drawer-closed"
      title="Drawer is closed"
      description="Open the drawer with a starting cash count to begin the day."
    >
      <template #action>
        <UiButton data-qa="drawer-open" @click="openSheetOpen = true">Open drawer</UiButton>
      </template>
    </UiEmptyState>

    <DrawerOpenSheet v-model:open="openSheetOpen" @submit="reload" />
    <DrawerExpenseSheet v-if="canRecordExpense" v-model:open="expenseSheetOpen" @submit="reload" />
    <DrawerCloseSheet v-model:open="closeSheetOpen" :expected="drawer?.breakdown.expected ?? 0" @submit="reload" />
  </div>
</template>
