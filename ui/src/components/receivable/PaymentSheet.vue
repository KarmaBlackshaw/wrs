<script setup lang="ts">
import type { TPayment, TPaymentMethod } from "@wrs/contract/payment";

import { MONEY_MAX } from "@wrs/contract/rules/moneyLimits";

import { recordReceivablePayment } from "@/services/receivable";
import { PAYMENT_METHOD_OPTIONS } from "@/types";

const open = defineModel<boolean>("open", { default: false });

const { customerId, balance } = defineProps<{
  customerId: string;
  balance: number;
}>();

const emit = defineEmits<{
  submit: [payment: TPayment];
}>();

const toast = useToast();
const { run, isRunning, error } = useAction(recordReceivablePayment, { inline: ["validation", "payment.over_balance"], onQueued: () => (open.value = false) });

const amountDraft = ref<number>();
const methodDraft = ref<TPaymentMethod>("cash");
const paymentId = ref(crypto.randomUUID());

const amountError = computed(() => {
  if (amountDraft.value == null) {
    return undefined;
  }

  if (amountDraft.value > MONEY_MAX) {
    return `Amount can't exceed ${formatMoney(MONEY_MAX)}`;
  }

  return amountDraft.value > balance ? `Amount is more than the ${formatMoney(balance)} owed` : undefined;
});

const hint = computed(() => `Balance owed ${formatMoney(balance)}. Applied to the oldest charges first.`);

const blockReason = computed(() => {
  if (amountDraft.value == null || amountDraft.value <= 0) {
    return "Enter the amount received";
  }

  return amountError.value != null ? "Fix the highlighted field." : undefined;
});

watch(open, (isOpen) => {
  if (isOpen) {
    amountDraft.value = undefined;
    methodDraft.value = "cash";
    paymentId.value = crypto.randomUUID();
  }
});

async function submit() {
  if (amountDraft.value == null) {
    return;
  }

  const payment = await run({ id: paymentId.value, customerId, amount: amountDraft.value, method: methodDraft.value });

  if (error.value != null || payment == null) {
    return;
  }

  toast.show("Payment recorded");
  emit("submit", payment);
  open.value = false;
}
</script>

<template>
  <UiBottomSheet v-model:open="open" title="Record payment">
    <div class="flex flex-col gap-4">
      <UiMoneyField v-model="amountDraft" data-qa="receivable-payment-amount" label="Amount received" :hint :error="amountError" />
      <UiSegmentedControl v-model="methodDraft" label="Method" :options="PAYMENT_METHOD_OPTIONS" />
      <p v-if="error != null" class="text-sm text-red-700" data-qa="receivable-payment-error">{{ error.message }}</p>
    </div>

    <template #footer>
      <div class="flex flex-col gap-2">
        <p v-if="blockReason != null" class="text-sm text-zinc-600" data-qa="receivable-payment-block-reason">{{ blockReason }}</p>
        <div class="flex justify-end gap-2">
          <UiButton data-qa="receivable-payment-submit" size="lg" :disabled="blockReason != null" :loading="isRunning" @click="submit">Record payment</UiButton>
        </div>
      </div>
    </template>
  </UiBottomSheet>
</template>
