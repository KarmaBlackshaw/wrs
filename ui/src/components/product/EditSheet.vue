<script setup lang="ts">
import type { TContainerTypeCode } from "@wrs/contract/container";
import type { TProduct, TProductKind } from "@wrs/contract/product";

import { updateProduct } from "@/services/product";

const product = defineModel<TProduct>("product");

const emit = defineEmits<{
  submit: [product: TProduct];
}>();

const toast = useToast();
const { run, isRunning, error } = useAction(updateProduct, { inline: ["validation"], onQueued: () => (product.value = undefined) });

const name = ref("");
const variationLabel = ref("");
const kind = ref<TProductKind>("refill");
const containerType = ref<TContainerTypeCode>("round");
const isActive = ref(true);

const isOpen = computed({
  get: () => product.value != null,
  set: (value) => {
    if (!value) {
      product.value = undefined;
    }
  },
});

const isVariation = computed(() => product.value?.parentId != null);
const needsContainerType = computed(() => kind.value === "refill" || kind.value === "container");

const blockReason = computed(() => {
  if (isVariation.value) {
    return variationLabel.value.trim().length === 0 ? "Enter a variation label." : undefined;
  }

  return name.value.trim().length === 0 ? "Enter a product name." : undefined;
});

watch(product, (current) => {
  if (current == null) {
    return;
  }

  name.value = current.name;
  variationLabel.value = current.variationLabel ?? "";
  kind.value = current.kind;
  containerType.value = current.containerType ?? "round";
  isActive.value = current.active;
});

async function submit() {
  if (product.value == null) {
    return;
  }

  const updated = await run({
    id: product.value.id,
    body: {
      ...(isVariation.value ? { variationLabel: variationLabel.value.trim() } : { name: name.value.trim() }),
      kind: kind.value,
      containerType: needsContainerType.value ? containerType.value : null,
      active: isActive.value,
    },
  });

  if (error.value != null || updated == null) {
    return;
  }

  emit("submit", updated);
  product.value = undefined;
  toast.show("Saved");
}
</script>

<template>
  <UiBottomSheet v-model:open="isOpen" title="Edit product">
    <div class="flex flex-col gap-4">
      <UiField v-if="isVariation" v-model="variationLabel" label="Variation label" data-qa="product-edit-variation-label" />
      <UiField v-else v-model="name" label="Product name" data-qa="product-edit-name" />
      <UiSelect v-model="kind" label="Kind" :options="PRODUCT_KIND_OPTIONS" />
      <UiSelect v-if="needsContainerType" v-model="containerType" label="Container type" :options="CONTAINER_TYPE_OPTIONS" />
      <UiCheckbox v-model="isActive" label="Active" />
    </div>

    <template #footer>
      <div class="flex flex-col gap-2">
        <p v-if="blockReason != null" id="edit-product-block-reason" class="text-sm text-zinc-600" data-qa="product-edit-block-reason">{{ blockReason }}</p>
        <p v-if="error != null" role="alert" class="text-sm text-red-700" data-qa="product-edit-error">{{ error.message }}</p>
        <div class="flex justify-end gap-2">
          <UiButton
            size="lg"
            :disabled="blockReason != null"
            :loading="isRunning"
            data-qa="product-edit-save"
            :aria-describedby="blockReason != null ? 'edit-product-block-reason' : undefined"
            @click="submit"
            >Save changes</UiButton
          >
        </div>
      </div>
    </template>
  </UiBottomSheet>
</template>
