<script setup lang="ts">
import type { TCreditAdjustment } from "@wrs/contract/receivable";

import { MONEY_MAX } from "@wrs/contract/rules/moneyLimits";

import { createCreditAdjustment } from "@/services/receivable";
import type { TOption } from "@/types";

type TDirection = "increase" | "decrease";

const open = defineModel<boolean>("open", { default: false });

const { customerId, balance } = defineProps<{
  customerId: string;
  balance: number;
}>();

const emit = defineEmits<{
  submit: [adjustment: TCreditAdjustment];
}>();

const toast = useToast();
const { run, isRunning, error } = useAction(createCreditAdjustment, { inline: ["validation", "payment.over_balance"], onQueued: () => (open.value = false) });

const directionOptions: TOption<TDirection>[] = [
  { value: "increase", label: "Increase balance" },
  { value: "decrease", label: "Reduce balance" },
];

const directionDraft = ref<TDirection>("decrease");
const amountDraft = ref<number>();
const reasonDraft = ref("");
const adjustmentId = ref(crypto.randomUUID());

const reason = computed(() => reasonDraft.value.trim());

const amountError = computed(() => {
  if (amountDraft.value == null) {
    return undefined;
  }

  if (amountDraft.value > MONEY_MAX) {
    return `Amount can't exceed ${formatMoney(MONEY_MAX)}`;
  }

  return directionDraft.value === "decrease" && amountDraft.value > balance ? `Amount is more than the ${formatMoney(balance)} owed` : undefined;
});

const blockReason = computed(() => {
  if (amountDraft.value == null || amountDraft.value <= 0) {
    return "Enter the adjustment amount";
  }

  if (amountError.value != null) {
    return "Fix the highlighted field.";
  }

  return reason.value.length === 0 ? "A reason is required" : undefined;
});

watch(open, (isOpen) => {
  if (isOpen) {
    directionDraft.value = "decrease";
    amountDraft.value = undefined;
    reasonDraft.value = "";
    adjustmentId.value = crypto.randomUUID();
  }
});

async function submit() {
  if (amountDraft.value == null) {
    return;
  }

  const amount = directionDraft.value === "decrease" ? -amountDraft.value : amountDraft.value;
  const adjustment = await run({ id: adjustmentId.value, customerId, amount, reason: reason.value });

  if (error.value != null || adjustment == null) {
    return;
  }

  toast.show("Adjustment saved");
  emit("submit", adjustment);
  open.value = false;
}
</script>

<template>
  <UiBottomSheet v-model:open="open" title="Add adjustment">
    <div class="flex flex-col gap-4">
      <UiSegmentedControl v-model="directionDraft" label="Effect" :options="directionOptions" />
      <UiMoneyField
        v-model="amountDraft"
        data-qa="receivable-adjustment-amount"
        label="Amount"
        :hint="`Balance owed ${formatMoney(balance)}`"
        :error="amountError"
      />
      <UiTextarea v-model="reasonDraft" data-qa="receivable-adjustment-reason" label="Reason" />
      <p v-if="error != null" class="text-sm text-red-700" data-qa="receivable-adjustment-error">{{ error.message }}</p>
    </div>

    <template #footer>
      <div class="flex flex-col gap-2">
        <p v-if="blockReason != null" class="text-sm text-zinc-600" data-qa="receivable-adjustment-block-reason">{{ blockReason }}</p>
        <div class="flex justify-end gap-2">
          <UiButton data-qa="receivable-adjustment-submit" size="lg" :disabled="blockReason != null" :loading="isRunning" @click="submit"
            >Save adjustment</UiButton
          >
        </div>
      </div>
    </template>
  </UiBottomSheet>
</template>
