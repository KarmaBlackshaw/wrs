<script setup lang="ts">
import type { TTrip } from "@wrs/contract/trip";

import { IconTruck } from "@/components";
import { FILTER_FIELDS_CLASS } from "@/constants/layout";
import { ROUTES, type TAttachmentSheetTarget, type TRowAction, type TTableColumn } from "@/types";

definePage({ meta: { title: "Trips", permissions: ["trips.view"] } });

const authStore = useAuthStore();
const router = useRouter();
const { status, riderId, from, to, page, clampTo, data, isLoading, error, reload, riderFilterOptions, pageSize } = useTripList();

const canReconcile = computed(() => authStore.hasPermission("trips.manage", "trips.dispatch"));

const columns: TTableColumn[] = [
  { key: "rider", label: "Rider" },
  { key: "expectedCash", label: "Expected cash", align: "right" },
  { key: "cashRemitted", label: "Remitted", align: "right" },
  { key: "cashVariance", label: "Variance", align: "right", card: "aside" },
];

function openTrip({ id }: TTrip) {
  if (!canReconcile.value) {
    return;
  }

  router.push(ROUTES.CASHIER.TRIPS.RECONCILE(id));
}

const attachmentTarget = ref<TAttachmentSheetTarget>();

function tripActions(row: TTrip): TRowAction[] {
  return [
    {
      label: "Attachments",
      onSelect: () => (attachmentTarget.value = { recordType: "trip", recordId: row.id, title: `${row.riderName} trip attachments` }),
    },
  ];
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiDataTable
      :clickable="canReconcile"
      title="Trips"
      :icon="IconTruck"
      :columns="columns"
      :rows="data?.items ?? []"
      :total="data?.total"
      :is-loading="isLoading"
      :error="error?.message"
      :row-key="(row) => row.id"
      :row-actions="tripActions"
      @row-click="openTrip"
      @retry="reload"
    >
      <template #filters>
        <div :class="FILTER_FIELDS_CLASS">
          <UiSelect v-model="status" data-qa="owner-trips-filter-status" label="Status" :options="TRIP_STATUS_FILTER_OPTIONS" />
          <UiSelect v-model="riderId" data-qa="owner-trips-filter-rider" label="Rider" :options="riderFilterOptions" />
          <UiField v-model="from" data-qa="owner-trips-filter-from" label="From" type="date" />
          <UiField v-model="to" data-qa="owner-trips-filter-to" label="To" type="date" />
        </div>
      </template>
      <template #cell-rider="{ row }">
        <div class="flex flex-col items-start gap-1">
          <span class="font-medium">{{ row.riderName }}</span>
          <span class="text-xs text-zinc-500">{{ formatDateTime(row.loadedAt) }}</span>
          <UiStatusPill :tone="TRIP_STATUS_TONE[row.status]">{{ TRIP_STATUS_LABEL[row.status] }}</UiStatusPill>
        </div>
      </template>
      <template #cell-expectedCash="{ row }">
        <UiMoneyText :centavos="row.expectedCash" />
      </template>
      <template #cell-cashRemitted="{ row }">
        <UiMoneyText v-if="row.cashRemitted != null" :centavos="row.cashRemitted" />
        <span v-else class="text-zinc-400">-</span>
      </template>
      <template #cell-cashVariance="{ row }">
        <UiMoneyText v-if="row.cashVariance != null" :centavos="row.cashVariance" :tone="row.cashVariance === 0 ? 'default' : 'danger'" />
        <span v-else class="text-zinc-400">-</span>
      </template>
      <template #empty>
        <UiEmptyState title="No trips match" />
      </template>
      <template #footer>
        <UiPagination v-if="data != null" v-model:page="page" :total="data.total" :page-size="pageSize" @clamp="clampTo" />
      </template>
    </UiDataTable>

    <AttachmentSheet v-model:target="attachmentTarget" />
  </div>
</template>
