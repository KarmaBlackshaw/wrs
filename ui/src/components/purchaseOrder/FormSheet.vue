<script setup lang="ts">
import type { TPurchaseOrderDetail, TPurchaseOrderLineInput } from "@wrs/contract/purchaseOrder";

import { listConsumables } from "@/services/consumable";
import { listProducts } from "@/services/product";
import { createPurchaseOrder, updatePurchaseOrder } from "@/services/purchaseOrder";
import { listSupplierOptions } from "@/services/supplier";
import type { TOption } from "@/types";

type TLineDraft = {
  key: number;
  item: string | null;
  qty?: number;
  unitCost?: number;
};

const open = defineModel<boolean>("open", { default: false });

const { purchaseOrder } = defineProps<{
  purchaseOrder?: TPurchaseOrderDetail;
}>();

const emit = defineEmits<{
  submit: [purchaseOrder: TPurchaseOrderDetail];
}>();

const toast = useToast();

const {
  run: create,
  isRunning: isCreating,
  error: createError,
} = useAction(createPurchaseOrder, { inline: ["validation"], onQueued: () => (open.value = false) });

const {
  run: update,
  isRunning: isUpdating,
  error: updateError,
} = useAction(updatePurchaseOrder, { inline: ["validation", "purchase_order.invalid_status"], onQueued: () => (open.value = false) });

async function loadSources(signal: AbortSignal) {
  const [suppliers, products, consumables] = await Promise.all([listSupplierOptions(signal), listProducts({}, signal), listConsumables(signal)]);

  return { suppliers, products, consumables };
}

const { data: sources, reload: reloadSources } = useResource(loadSources);

const supplierId = ref<string | null>(null);
const expectedOn = ref("");
const notes = ref("");
const lines = ref<TLineDraft[]>([]);

let nextKey = 0;

const isEdit = computed(() => purchaseOrder != null);
const isRunning = computed(() => isCreating.value || isUpdating.value);
const error = computed(() => (isEdit.value ? updateError.value : createError.value));

const supplierOptions = computed<TOption[]>(() => (sources.value?.suppliers ?? []).map(({ id, name }) => ({ value: id, label: name })));

const itemOptions = computed<TOption[]>(() => [
  ...(sources.value?.products ?? []).map(({ id, name }) => ({ value: `product:${id}`, label: `${name} (product)` })),
  ...(sources.value?.consumables ?? []).map(({ id, name, unit }) => ({ value: `consumable:${id}`, label: `${name} (${unit})` })),
]);

const total = computed(() => lines.value.reduce((sum, { qty, unitCost }) => sum + Math.round((qty ?? 0) * (unitCost ?? 0)), 0));

const blockReason = computed(() => {
  if (supplierId.value == null) {
    return "Pick a supplier.";
  }

  if (lines.value.length === 0) {
    return "Add at least one line.";
  }

  if (lines.value.some(({ item, qty, unitCost }) => item == null || qty == null || qty <= 0 || unitCost == null)) {
    return "Every line needs an item, a quantity and a unit cost.";
  }

  return undefined;
});

function newLine(): TLineDraft {
  nextKey += 1;

  return { key: nextKey, item: null };
}

function itemValue({ productId, consumableId }: { productId: string | null; consumableId: string | null }) {
  if (productId != null) {
    return `product:${productId}`;
  }

  return consumableId != null ? `consumable:${consumableId}` : null;
}

function toLineInput({ item, qty, unitCost }: TLineDraft): TPurchaseOrderLineInput | undefined {
  if (item == null || qty == null || unitCost == null) {
    return undefined;
  }

  const [kind, id] = item.split(":");

  if (id == null) {
    return undefined;
  }

  return kind === "product" ? { productId: id, qty, unitCost } : { consumableId: id, qty, unitCost };
}

function addLine() {
  lines.value.push(newLine());
}

function removeLine(key: number) {
  lines.value = lines.value.filter((line) => line.key !== key);
}

watch(open, (isOpen) => {
  if (!isOpen) {
    return;
  }

  reloadSources();

  supplierId.value = purchaseOrder?.supplierId ?? null;
  expectedOn.value = purchaseOrder?.expectedOn ?? "";
  notes.value = purchaseOrder?.notes ?? "";
  lines.value = purchaseOrder?.lines.map((line) => ({ ...newLine(), item: itemValue(line), qty: line.qty, unitCost: line.unitCost })) ?? [newLine()];
});

async function submit() {
  if (supplierId.value == null) {
    return;
  }

  const body = {
    supplierId: supplierId.value,
    expectedOn: expectedOn.value === "" ? null : expectedOn.value,
    notes: notes.value.trim() === "" ? null : notes.value.trim(),
    lines: lines.value.map(toLineInput).filter((line) => line != null),
  };

  const saved = purchaseOrder != null ? await update({ id: purchaseOrder.id, body }) : await create(body);

  if (error.value != null || saved == null) {
    return;
  }

  emit("submit", saved);
  open.value = false;
  toast.show("Saved");
}
</script>

<template>
  <UiBottomSheet v-model:open="open" :title="isEdit ? 'Edit purchase order' : 'New purchase order'">
    <div class="flex flex-col gap-4">
      <UiSelect v-model="supplierId" label="Supplier" :options="supplierOptions" placeholder="Pick a supplier" data-qa="purchase-order-form-supplier" />
      <UiField v-model="expectedOn" label="Expected on" type="date" data-qa="purchase-order-form-expected-on" />
      <UiTextarea v-model="notes" label="Notes" data-qa="purchase-order-form-notes" />

      <UiSection title="Lines">
        <template #actions>
          <UiButton variant="secondary" size="sm" data-qa="purchase-order-form-add-line" @click="addLine">Add line</UiButton>
        </template>
        <div class="flex flex-col gap-3">
          <div
            v-for="(line, index) in lines"
            :key="line.key"
            class="flex flex-col gap-3 rounded-lg border border-zinc-200 p-3"
            :data-qa="`purchase-order-form-line-${index + 1}`"
          >
            <UiSelect
              v-model="line.item"
              label="Item"
              :options="itemOptions"
              placeholder="Pick an item"
              :data-qa="`purchase-order-form-line-${index + 1}-item`"
            />
            <div class="grid grid-cols-2 gap-3">
              <UiNumberField
                v-model="line.qty"
                label="Quantity"
                :min="0.001"
                :step="0.001"
                :is-integer="false"
                :data-qa="`purchase-order-form-line-${index + 1}-qty`"
              />
              <UiMoneyField v-model="line.unitCost" label="Unit cost" :data-qa="`purchase-order-form-line-${index + 1}-unit-cost`" />
            </div>
            <div class="flex justify-end">
              <UiButton variant="ghost" size="sm" :data-qa="`purchase-order-form-line-${index + 1}-remove`" @click="removeLine(line.key)">Remove</UiButton>
            </div>
          </div>
        </div>
      </UiSection>
    </div>

    <template #footer>
      <div class="flex flex-col gap-2">
        <div class="flex items-center justify-between text-sm font-medium text-zinc-700">
          <span>Total</span>
          <UiMoneyText :centavos="total" data-qa="purchase-order-form-total" />
        </div>
        <p v-if="blockReason != null" class="text-sm text-zinc-600" data-qa="purchase-order-form-block-reason">{{ blockReason }}</p>
        <p v-if="error != null" class="text-sm text-red-700" data-qa="purchase-order-form-error">{{ error.message }}</p>
        <div class="flex justify-end gap-2">
          <UiButton size="lg" :disabled="blockReason != null" :loading="isRunning" data-qa="purchase-order-form-submit" @click="submit"
            >Save purchase order</UiButton
          >
        </div>
      </div>
    </template>
  </UiBottomSheet>
</template>
