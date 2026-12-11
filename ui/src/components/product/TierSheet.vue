<script setup lang="ts">
import type { TPriceTier } from "@wrs/contract/pricing";
import type { TProduct } from "@wrs/contract/product";

import { listPriceTiers, removePriceTier, setPriceTier } from "@/services/priceTier";
import type { TRowAction, TTableColumn } from "@/types";

const product = defineModel<TProduct>("product");

const emit = defineEmits<{
  submit: [];
}>();

const toast = useToast();

const saveAction = useAction(setPriceTier, {
  inline: ["validation"],
  onQueued: () => {
    minQty.value = undefined;
    amount.value = undefined;
  },
});
const removeAction = useAction(removePriceTier);

const {
  data: tiers,
  isLoading,
  error: loadError,
  reload,
} = useResource(async (signal) => (product.value != null ? listPriceTiers(product.value.id, signal) : []), { watch: product });

const audience = ref("everyone");
const minQty = ref<number>();
const amount = ref<number>();

const isOpen = computed({
  get: () => product.value != null,
  set: (value) => {
    if (!value) {
      product.value = undefined;
    }
  },
});

const tierCustomerType = computed(() => (audience.value === "retail" || audience.value === "wholesale" ? audience.value : null));
const minimumQty = computed(() => (tierCustomerType.value == null ? 2 : 1));

const blockReason = computed(() => {
  if (minQty.value == null || minQty.value < minimumQty.value) {
    return `Enter a minimum quantity of ${minimumQty.value} or more.`;
  }

  return amount.value == null ? "Enter a price." : undefined;
});

watch(product, (current) => {
  if (current == null) {
    return;
  }

  audience.value = "everyone";
  minQty.value = undefined;
  amount.value = undefined;
});

const columns: TTableColumn[] = [
  { key: "audience", label: "Who gets it" },
  { key: "effectiveFrom", label: "From" },
  { key: "amount", label: "Price each", align: "right", card: "aside" },
];

function tierKey(tier: TPriceTier) {
  return `${tier.customerType ?? "everyone"}-${tier.minQty}`;
}

function tierTitle(tier: TPriceTier) {
  const audience = tier.customerType != null ? CUSTOMER_TYPE_LABEL[tier.customerType] : "Everyone";

  return `${audience} · ${tier.minQty}+ units`;
}

function tierActions(tier: TPriceTier): TRowAction[] {
  return [{ label: "Remove", variant: "danger", onSelect: () => removeTier(tier) }];
}

async function addTier() {
  if (product.value == null || minQty.value == null || amount.value == null) {
    return;
  }

  const saved = await saveAction.run({
    productId: product.value.id,
    body: { customerType: tierCustomerType.value, minQty: minQty.value, amount: amount.value },
  });

  if (saved == null) {
    return;
  }

  minQty.value = undefined;
  amount.value = undefined;
  toast.show("Wholesale price saved");
  await reload();
  emit("submit");
}

async function removeTier(tier: TPriceTier) {
  const removed = await removeAction.run({ productId: tier.productId, body: { customerType: tier.customerType, minQty: tier.minQty } });

  if (removed == null) {
    return;
  }

  toast.show("Wholesale price removed");
  await reload();
  emit("submit");
}
</script>

<template>
  <UiBottomSheet v-model:open="isOpen" title="Wholesale prices">
    <div class="flex flex-col gap-4" data-qa="product-tiers">
      <p class="text-sm text-zinc-500">
        {{ product?.name }}<template v-if="product?.currentPrice != null"> · normal price <UiMoneyText :centavos="product.currentPrice" size="sm" /></template>
      </p>

      <UiDataTable
        bare
        :columns
        :rows="tiers ?? []"
        :row-key="tierKey"
        :row-label="tierTitle"
        :row-actions="tierActions"
        :is-loading
        :error="loadError?.message"
        data-qa="product-tiers-list"
        @retry="reload"
      >
        <template #cell-audience="{ row }">
          <span :data-qa="`product-tier-${tierKey(row)}`">{{ tierTitle(row) }}</span>
        </template>
        <template #cell-effectiveFrom="{ row }">
          <span class="text-zinc-700">{{ formatDate(row.effectiveFrom) }}</span>
        </template>
        <template #cell-amount="{ row }">
          <UiMoneyText :centavos="row.amount" size="sm" />
        </template>
        <template #empty>
          <UiEmptyState title="No wholesale prices yet" description="Add a price that applies from a minimum quantity." />
        </template>
      </UiDataTable>

      <div class="flex flex-col gap-4 rounded-xl border border-zinc-200 p-4" data-qa="product-tier-form">
        <h4 class="text-sm font-semibold text-zinc-900">Add a price</h4>
        <UiSelect v-model="audience" label="Who gets it" :options="TIER_AUDIENCE_OPTIONS" data-qa="product-tier-audience" />
        <UiNumberField v-model="minQty" label="Minimum quantity" :min="minimumQty" data-qa="product-tier-min-qty" />
        <UiMoneyField
          v-model="amount"
          label="Price each (₱)"
          hint="Applies from today. The normal price still applies below the minimum."
          data-qa="product-tier-amount"
        />
        <p v-if="blockReason != null" class="text-sm text-zinc-600" data-qa="product-tier-block-reason">{{ blockReason }}</p>
        <p v-if="saveAction.error.value != null" class="text-sm text-red-700" data-qa="product-tier-save-error">{{ saveAction.error.value.message }}</p>
        <div class="flex justify-end">
          <UiButton size="lg" :disabled="blockReason != null" :loading="saveAction.isRunning.value" data-qa="product-tier-save" @click="addTier"
            >Add price</UiButton
          >
        </div>
      </div>
    </div>
  </UiBottomSheet>
</template>
