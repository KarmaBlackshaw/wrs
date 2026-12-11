<script setup lang="ts">
import type { TCustomerPrice, TCustomerType } from "@wrs/contract/pricing";

import { getCustomerPricing, removeCustomerPrice, setCustomerType } from "@/services/customerPrice";
import type { TRowAction, TTableColumn } from "@/types";

const { customerId } = defineProps<{
  customerId: string;
}>();

const authStore = useAuthStore();
const toast = useToast();
const confirmDialog = useConfirm();

const canManageCustomers = computed(() => authStore.hasPermission("sales.customers_manage"));

const { data: pricing, error, reload } = useResource((signal) => getCustomerPricing(customerId, signal), { watch: () => customerId });
const typeAction = useAction(setCustomerType);
const removeAction = useAction(removeCustomerPrice);

const customerType = ref<TCustomerType>("retail");
const isSheetOpen = ref(false);
const editing = ref<TCustomerPrice>();

watch(
  pricing,
  (current) => {
    if (current != null) {
      customerType.value = current.customerType;
    }
  },
  { immediate: true }
);

async function changeType(next: TCustomerType) {
  if (pricing.value == null || next === pricing.value.customerType) {
    return;
  }

  const saved = await typeAction.run({ customerId, body: { customerType: next } });

  if (saved == null) {
    customerType.value = pricing.value.customerType;

    return;
  }

  toast.show(`Customer is now ${CUSTOMER_TYPE_LABEL[next].toLowerCase()}`);
  await reload();
}

const columns: TTableColumn[] = [
  { key: "productName", label: "Product" },
  { key: "effectiveFrom", label: "Since" },
  { key: "amount", label: "Price", align: "right", card: "aside" },
];

function priceActions(price: TCustomerPrice): TRowAction[] {
  if (!canManageCustomers.value) {
    return [];
  }

  return [
    { label: "Change", onSelect: () => openChange(price) },
    { label: "Remove", variant: "danger", onSelect: () => remove(price) },
  ];
}

function openAdd() {
  editing.value = undefined;
  isSheetOpen.value = true;
}

function openChange(price: TCustomerPrice) {
  editing.value = price;
  isSheetOpen.value = true;
}

async function remove(price: TCustomerPrice) {
  const isConfirmed = await confirmDialog.confirm({
    title: "Remove special price",
    message: `${price.productName} goes back to the normal or wholesale price for this customer.`,
  });

  if (!isConfirmed) {
    return;
  }

  const removed = await removeAction.run({ customerId, body: { productId: price.productId } });

  if (removed == null) {
    return;
  }

  toast.show("Special price removed");
  await reload();
}
</script>

<template>
  <UiCard title="Pricing" data-qa="customer-pricing">
    <p v-if="error != null" class="text-sm text-red-700" data-qa="customer-pricing-error">{{ error.message }}</p>
    <div v-else-if="pricing != null" class="flex flex-col gap-4">
      <div class="flex flex-col gap-2">
        <p class="text-sm text-zinc-500">Wholesale customers get wholesale prices. A special price below always wins.</p>
        <UiSegmentedControl
          v-if="canManageCustomers"
          v-model="customerType"
          label="Customer type"
          :options="CUSTOMER_TYPE_OPTIONS"
          data-qa="customer-type"
          @update:model-value="changeType"
        />
        <p v-else class="text-sm font-medium text-zinc-900" data-qa="customer-type">{{ CUSTOMER_TYPE_LABEL[customerType] }}</p>
      </div>

      <div class="flex flex-col gap-2">
        <div class="flex items-center justify-between gap-2">
          <h4 class="text-sm font-semibold text-zinc-900">Special prices</h4>
          <UiButton v-if="canManageCustomers" size="md" variant="secondary" data-qa="customer-price-add" @click="openAdd">Add special price</UiButton>
        </div>
        <UiDataTable
          bare
          :columns
          :rows="pricing.prices"
          :row-key="(row) => row.productId"
          :row-label="(row) => row.productName"
          :row-actions="priceActions"
          data-qa="customer-prices-list"
        >
          <template #cell-productName="{ row }">
            <span :data-qa="`customer-price-${row.productId}`">{{ row.productName }}</span>
          </template>
          <template #cell-effectiveFrom="{ row }">
            <span class="text-zinc-700">{{ formatDate(row.effectiveFrom) }}</span>
          </template>
          <template #cell-amount="{ row }">
            <UiMoneyText :centavos="row.amount" size="sm" />
          </template>
          <template #empty>
            <p class="text-sm text-zinc-500" data-qa="customer-prices-empty">No special prices. This customer pays the normal price.</p>
          </template>
        </UiDataTable>
      </div>
    </div>

    <CustomerPriceSheet v-if="canManageCustomers" v-model:open="isSheetOpen" :customer-id="customerId" :price="editing" @submit="reload" />
  </UiCard>
</template>
