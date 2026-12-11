<script setup lang="ts">
import type { TCustomerPrice } from "@wrs/contract/pricing";

import { setCustomerPrice } from "@/services/customerPrice";

const open = defineModel<boolean>("open", { required: true });

const { customerId, price } = defineProps<{
  customerId: string;
  price?: TCustomerPrice;
}>();

const emit = defineEmits<{
  submit: [];
}>();

const toast = useToast();
const productStore = useProductStore();
const { run, isRunning, error } = useAction(setCustomerPrice, { inline: ["validation"], onQueued: () => (open.value = false) });

const productId = ref<string | null>(null);
const amount = ref<number>();

const productOptions = computed(() =>
  productStore.products.filter(({ active, currentPrice }) => active && currentPrice != null).map(({ id, name }) => ({ value: id, label: name }))
);

const selectedProduct = computed(() => productStore.products.find(({ id }) => id === productId.value));

const blockReason = computed(() => {
  if (productId.value == null) {
    return "Pick a product.";
  }

  return amount.value == null ? "Enter a price." : undefined;
});

watch(open, async (isOpen) => {
  if (!isOpen) {
    return;
  }

  productId.value = price?.productId ?? null;
  amount.value = price?.amount;
  await productStore.load();
});

async function submit() {
  if (productId.value == null || amount.value == null) {
    return;
  }

  const saved = await run({ customerId, body: { productId: productId.value, amount: amount.value } });

  if (saved == null) {
    return;
  }

  open.value = false;
  toast.show("Special price saved");
  emit("submit");
}
</script>

<template>
  <UiBottomSheet v-model:open="open" :title="price != null ? 'Change special price' : 'Add special price'">
    <div class="flex flex-col gap-4" data-qa="customer-price-form">
      <UiSelect v-model="productId" label="Product" :options="productOptions" :disabled="price != null" data-qa="customer-price-product" />
      <p v-if="selectedProduct?.currentPrice != null" class="text-sm text-zinc-500">
        Normal price <UiMoneyText :centavos="selectedProduct.currentPrice" size="sm" />
      </p>
      <UiMoneyField
        v-model="amount"
        label="Price each (₱)"
        hint="Replaces the normal and wholesale price for this customer from today."
        data-qa="customer-price-amount"
      />
    </div>

    <template #footer>
      <div class="flex flex-col gap-2">
        <p v-if="blockReason != null" class="text-sm text-zinc-600" data-qa="customer-price-block-reason">{{ blockReason }}</p>
        <p v-if="error != null" class="text-sm text-red-700" data-qa="customer-price-error">{{ error.message }}</p>
        <div class="flex justify-end gap-2">
          <UiButton size="lg" :disabled="blockReason != null" :loading="isRunning" data-qa="customer-price-save" @click="submit">Save price</UiButton>
        </div>
      </div>
    </template>
  </UiBottomSheet>
</template>
