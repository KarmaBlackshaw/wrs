<script setup lang="ts">
import type { TPurchaseOrderDetail } from "@wrs/contract/purchaseOrder";

import { receivePurchaseOrder } from "@/services/purchaseOrder";

type TReceiveDraft = {
  lineId: string;
  itemName: string;
  unit: string;
  remainingQty: number;
  qty?: number;
  unitCost?: number;
};

const purchaseOrder = defineModel<TPurchaseOrderDetail>("purchaseOrder");

const emit = defineEmits<{
  submit: [purchaseOrder: TPurchaseOrderDetail];
}>();

const toast = useToast();

const { run, isRunning, error } = useAction(receivePurchaseOrder, {
  inline: ["validation", "purchase_order.over_receipt", "purchase_order.invalid_status"],
  onQueued: () => (purchaseOrder.value = undefined),
});

const notes = ref("");
const drafts = ref<TReceiveDraft[]>([]);

const open = computed({
  get: () => purchaseOrder.value != null,
  set: (isOpen) => {
    if (!isOpen) {
      purchaseOrder.value = undefined;
    }
  },
});

const receivingDrafts = computed(() => drafts.value.filter(({ qty }) => qty != null && qty > 0));

const blockReason = computed(() => {
  if (receivingDrafts.value.length === 0) {
    return "Enter a quantity for at least one line.";
  }

  if (receivingDrafts.value.some(({ qty, remainingQty }) => qty != null && qty > remainingQty)) {
    return "A quantity is more than what is still outstanding.";
  }

  if (receivingDrafts.value.some(({ unitCost }) => unitCost == null)) {
    return "Enter a unit cost for every received line.";
  }

  return undefined;
});

watch(open, (isOpen) => {
  if (!isOpen || purchaseOrder.value == null) {
    return;
  }

  notes.value = "";

  drafts.value = purchaseOrder.value.lines
    .filter(({ remainingQty }) => remainingQty > 0)
    .map(({ id, itemName, unit, remainingQty, unitCost }) => ({ lineId: id, itemName, unit, remainingQty, qty: remainingQty, unitCost }));
});

async function submit() {
  if (purchaseOrder.value == null) {
    return;
  }

  const body = {
    notes: notes.value.trim() === "" ? null : notes.value.trim(),
    lines: receivingDrafts.value.flatMap(({ lineId, qty, unitCost }) => (qty != null && unitCost != null ? [{ lineId, qty, unitCost }] : [])),
  };

  const received = await run({ id: purchaseOrder.value.id, body });

  if (error.value != null || received == null) {
    return;
  }

  emit("submit", received);
  purchaseOrder.value = undefined;
  toast.show("Delivery received");
}
</script>

<template>
  <UiBottomSheet v-model:open="open" title="Receive delivery">
    <div class="flex flex-col gap-4">
      <p v-if="purchaseOrder != null" class="text-sm text-zinc-600">
        {{ purchaseOrder.number }} · {{ purchaseOrder.supplierName }}. Enter what arrived; leave the rest outstanding for a later delivery.
      </p>

      <div
        v-for="draft in drafts"
        :key="draft.lineId"
        class="flex flex-col gap-3 rounded-lg border border-zinc-200 p-3"
        :data-qa="`purchase-order-receive-line-${draft.lineId}`"
      >
        <p class="text-sm font-medium text-zinc-900">{{ draft.itemName }} · {{ draft.remainingQty }} {{ draft.unit }} outstanding</p>
        <div class="grid grid-cols-2 gap-3">
          <UiNumberField
            v-model="draft.qty"
            label="Received"
            :min="0"
            :max="draft.remainingQty"
            :step="0.001"
            :is-integer="false"
            :data-qa="`purchase-order-receive-line-${draft.lineId}-qty`"
          />
          <UiMoneyField v-model="draft.unitCost" label="Unit cost" :data-qa="`purchase-order-receive-line-${draft.lineId}-unit-cost`" />
        </div>
      </div>

      <UiTextarea v-model="notes" label="Notes" data-qa="purchase-order-receive-notes" />
    </div>

    <template #footer>
      <div class="flex flex-col gap-2">
        <p v-if="blockReason != null" class="text-sm text-zinc-600" data-qa="purchase-order-receive-block-reason">{{ blockReason }}</p>
        <p v-if="error != null" class="text-sm text-red-700" data-qa="purchase-order-receive-error">{{ error.message }}</p>
        <div class="flex justify-end gap-2">
          <UiButton size="lg" :disabled="blockReason != null" :loading="isRunning" data-qa="purchase-order-receive-submit" @click="submit">Receive</UiButton>
        </div>
      </div>
    </template>
  </UiBottomSheet>
</template>
