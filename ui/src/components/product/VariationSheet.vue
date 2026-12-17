<script setup lang="ts">
import type { TProduct } from "@wrs/contract/product";

import { createVariation } from "@/services/product";

const product = defineModel<TProduct>("product");

const emit = defineEmits<{
  submit: [variation: TProduct];
}>();

const toast = useToast();
const { run, isRunning, error } = useAction(createVariation, { inline: ["validation"], onQueued: () => (product.value = undefined) });

const label = ref("");
const price = ref<number>();

const isOpen = computed({
  get: () => product.value != null,
  set: (value) => {
    if (!value) {
      product.value = undefined;
    }
  },
});

const blockReason = computed(() => {
  if (label.value.trim().length === 0) {
    return "Enter a variation label.";
  }

  return price.value == null || price.value <= 0 ? "Enter a price above zero." : undefined;
});

watch(product, (current) => {
  if (current == null) {
    return;
  }

  label.value = "";
  price.value = current.currentPrice ?? undefined;
});

async function submit() {
  if (product.value == null || price.value == null) {
    return;
  }

  const variation = await run({ productId: product.value.id, body: { label: label.value.trim(), price: price.value } });

  if (error.value != null || variation == null) {
    return;
  }

  emit("submit", variation);
  product.value = undefined;
  toast.show("Variation added");
}
</script>

<template>
  <UiBottomSheet v-model:open="isOpen" title="Add variation">
    <div class="flex flex-col gap-4" data-qa="product-variation-form">
      <p class="text-sm text-zinc-500">{{ product?.name }}</p>
      <UiField
        v-model="label"
        label="Variation label"
        hint="For example 1L or 350mL. It has its own price and appears as a separate item in sales."
        data-qa="product-variation-label"
      />
      <UiMoneyField v-model="price" label="Price (₱)" data-qa="product-variation-price" />
    </div>

    <template #footer>
      <div class="flex flex-col gap-2">
        <p v-if="blockReason != null" class="text-sm text-zinc-600" data-qa="product-variation-block-reason">{{ blockReason }}</p>
        <p v-if="error != null" class="text-sm text-red-700" data-qa="product-variation-error">{{ error.message }}</p>
        <div class="flex justify-end gap-2">
          <UiButton size="lg" :disabled="blockReason != null" :loading="isRunning" data-qa="product-variation-save" @click="submit">Save variation</UiButton>
        </div>
      </div>
    </template>
  </UiBottomSheet>
</template>
