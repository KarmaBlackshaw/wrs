<script setup lang="ts">
import type { TPurchaseOrderDetail } from "@wrs/contract/purchaseOrder";

import { ACTION_GRID_CLASS } from "@/constants/layout";
import { cancelPurchaseOrder, closePurchaseOrder, getPurchaseOrder, sendPurchaseOrder } from "@/services/purchaseOrder";
import { ROUTES, type TTableColumn } from "@/types";

definePage({ meta: { title: "Purchase order", permissions: ["inventory.view"] } });

const authStore = useAuthStore();
const route = useRoute("/owner/inventory/purchase-orders/[id]");
const toast = useToast();
const confirmDialog = useConfirm();

const canManageInventory = computed(() => authStore.hasPermission("inventory.manage"));

const purchaseOrderId = computed(() => route.params.id);

const { data, isLoading, error, reload } = useResource((signal) => getPurchaseOrder(purchaseOrderId.value, signal), { watch: [purchaseOrderId] });

const { run: runSend, isRunning: isSending, error: sendError } = useAction(sendPurchaseOrder);
const { run: runCancel, isRunning: isCancelling, error: cancelError } = useAction(cancelPurchaseOrder);
const { run: runClose, isRunning: isClosing, error: closeError } = useAction(closePurchaseOrder);

const isEditOpen = ref(false);
const receiving = ref<TPurchaseOrderDetail>();

const title = computed(() => data.value?.number ?? "Purchase order");
const subtitle = computed(() => data.value?.supplierName);
const isDraft = computed(() => data.value?.status === "draft");
const isOrdered = computed(() => data.value?.status === "ordered");
const isPartlyReceived = computed(() => data.value?.status === "partly_received");
const canReceive = computed(() => isOrdered.value || isPartlyReceived.value);
const canCancel = computed(() => isDraft.value || isOrdered.value);

const columns: TTableColumn[] = [
  { key: "itemName", label: "Item" },
  { key: "qty", label: "Ordered", align: "right" },
  { key: "receivedQty", label: "Received", align: "right" },
  { key: "remainingQty", label: "Remaining", align: "right" },
  { key: "unitCost", label: "Unit cost", align: "right" },
  { key: "lineTotal", label: "Total", align: "right", card: "aside" },
];

async function confirmAndRun(
  options: { title: string; message: string; confirmLabel: string; variant?: "danger" },
  action: () => Promise<unknown>,
  actionError: () => unknown,
  done: string
) {
  const isConfirmed = await confirmDialog.confirm(options);

  if (!isConfirmed) {
    return;
  }

  const result = await action();

  if (actionError() != null || result == null) {
    reload();

    return;
  }

  toast.show(done);
  reload();
}

function send() {
  return confirmAndRun(
    { title: "Send purchase order?", message: "The order is marked as ordered and can no longer be edited.", confirmLabel: "Send" },
    () => runSend(purchaseOrderId.value),
    () => sendError.value,
    "Purchase order sent"
  );
}

function cancel() {
  return confirmAndRun(
    {
      title: "Cancel purchase order?",
      message: "Nothing received so far is undone, and no more can be received.",
      confirmLabel: "Cancel order",
      variant: "danger",
    },
    () => runCancel(purchaseOrderId.value),
    () => cancelError.value,
    "Purchase order cancelled"
  );
}

function close() {
  return confirmAndRun(
    {
      title: "Close purchase order?",
      message: "Remaining quantities are treated as short-delivered and the order is marked received.",
      confirmLabel: "Close order",
    },
    () => runClose(purchaseOrderId.value),
    () => closeError.value,
    "Purchase order closed"
  );
}

function openReceive() {
  receiving.value = data.value;
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiPageHeader :title :subtitle :back="ROUTES.OWNER.INVENTORY.PURCHASE_ORDERS.INDEX">
      <template v-if="data != null" #actions>
        <UiStatusPill :tone="PURCHASE_ORDER_STATUS_TONE[data.status]" data-qa="purchase-order-status">{{
          PURCHASE_ORDER_STATUS_LABEL[data.status]
        }}</UiStatusPill>
        <div v-if="canManageInventory" :class="ACTION_GRID_CLASS">
          <UiButton v-if="isDraft" variant="secondary" data-qa="purchase-order-edit" @click="isEditOpen = true">Edit</UiButton>
          <UiButton v-if="isDraft" :loading="isSending" data-qa="purchase-order-send" @click="send">Send</UiButton>
          <UiButton v-if="canReceive" data-qa="purchase-order-receive" @click="openReceive">Receive</UiButton>
          <UiButton v-if="isPartlyReceived" variant="secondary" :loading="isClosing" data-qa="purchase-order-close" @click="close">Close</UiButton>
          <UiButton v-if="canCancel" variant="danger" :loading="isCancelling" data-qa="purchase-order-cancel" @click="cancel">Cancel</UiButton>
        </div>
      </template>
    </UiPageHeader>

    <dl v-if="data != null" class="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4" data-qa="purchase-order-summary">
      <div>
        <dt class="text-zinc-500">Expected</dt>
        <dd class="text-zinc-900">{{ data.expectedOn != null ? formatDate(data.expectedOn) : "—" }}</dd>
      </div>
      <div>
        <dt class="text-zinc-500">Ordered</dt>
        <dd class="text-zinc-900">{{ data.orderedAt != null ? formatDate(data.orderedAt) : "—" }}</dd>
      </div>
      <div>
        <dt class="text-zinc-500">Created by</dt>
        <dd class="text-zinc-900">{{ data.createdByName }}</dd>
      </div>
      <div>
        <dt class="text-zinc-500">Received value</dt>
        <dd><UiMoneyText :centavos="data.receivedTotal" size="sm" /></dd>
      </div>
      <div v-if="data.notes != null" class="col-span-2 sm:col-span-4">
        <dt class="text-zinc-500">Notes</dt>
        <dd class="whitespace-pre-line text-zinc-900">{{ data.notes }}</dd>
      </div>
    </dl>

    <UiDataTable
      :columns
      :rows="data?.lines ?? []"
      :row-key="(row) => row.id"
      :row-label="(row) => row.itemName"
      :is-loading="isLoading"
      :error="error?.message"
      @retry="reload"
    >
      <template #cell-itemName="{ row }">
        <span class="block">{{ row.itemName }}</span>
        <span v-if="!row.isStocked" class="block text-sm text-zinc-500">Not stock-tracked</span>
      </template>
      <template #cell-qty="{ row }">{{ row.qty }} {{ row.unit }}</template>
      <template #cell-receivedQty="{ row }">{{ row.receivedQty }} {{ row.unit }}</template>
      <template #cell-remainingQty="{ row }">{{ row.remainingQty }} {{ row.unit }}</template>
      <template #cell-unitCost="{ row }">
        <UiMoneyText :centavos="row.unitCost" size="sm" />
      </template>
      <template #cell-lineTotal="{ row }">
        <UiMoneyText :centavos="row.lineTotal" />
      </template>
      <template #empty>
        <UiEmptyState title="No lines" />
      </template>
      <template v-if="data != null" #footer>
        <div class="flex items-center justify-end gap-2 text-sm font-medium text-zinc-700">
          <span>Total</span>
          <UiMoneyText :centavos="data.total" data-qa="purchase-order-total" />
        </div>
      </template>
    </UiDataTable>

    <UiSection v-if="data != null" title="Receipts">
      <UiEmptyState v-if="data.receipts.length === 0" title="Nothing received yet" />
      <ul v-else class="flex flex-col gap-3">
        <li v-for="receipt in data.receipts" :key="receipt.id" class="rounded-lg border border-zinc-200 p-3" :data-qa="`purchase-order-receipt-${receipt.id}`">
          <p class="text-sm font-medium text-zinc-900">{{ formatDateTime(receipt.createdAt) }} · {{ receipt.receivedByName }}</p>
          <p v-if="receipt.notes != null" class="text-sm text-zinc-600">{{ receipt.notes }}</p>
          <ul class="mt-1 flex flex-col gap-0.5 text-sm text-zinc-700">
            <li v-for="line in receipt.lines" :key="line.id" class="flex items-center justify-between gap-3">
              <span>{{ line.itemName }} × {{ line.qty }}</span>
              <UiMoneyText :centavos="line.total" size="sm" />
            </li>
          </ul>
        </li>
      </ul>
    </UiSection>

    <UiSection v-if="data != null" title="Attachments">
      <AttachmentPanel record-type="purchase_order" :record-id="data.id" />
    </UiSection>

    <PurchaseOrderFormSheet v-if="canManageInventory" v-model:open="isEditOpen" :purchase-order="data" @submit="reload" />
    <PurchaseOrderReceiveSheet v-if="canManageInventory" v-model:purchase-order="receiving" @submit="reload" />
  </div>
</template>
