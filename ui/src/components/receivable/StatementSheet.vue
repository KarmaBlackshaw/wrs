<script setup lang="ts">
import type { TStatement } from "@wrs/contract/receivable";

import { getCustomerStatement } from "@/services/receivable";

const DEFAULT_RANGE_DAYS = 30;

const open = defineModel<boolean>("open", { default: false });

const { customerId } = defineProps<{
  customerId: string;
}>();

const toast = useToast();
const { download } = useFileDownload();

async function generate({ from, to }: { from: string; to: string }) {
  const statement = await getCustomerStatement({ id: customerId, query: { from, to } });
  const blob = await buildStatementPdf(statement);

  return { statement, blob };
}

const { run, isRunning, error } = useAction(generate, { inline: ["validation"] });

const from = ref(todayIso());
const to = ref(todayIso());
const result = ref<{ statement: TStatement; blob: Blob }>();

const statement = computed(() => result.value?.statement);

const filename = computed(() => (statement.value != null ? `statement-${statement.value.from}-to-${statement.value.to}.pdf` : "statement.pdf"));

const blockReason = computed(() => (from.value.length === 0 || to.value.length === 0 || to.value < from.value ? "Enter a valid date range." : undefined));

watch(open, (isOpen) => {
  if (isOpen) {
    from.value = toManila(Date.now())
      .subtract(DEFAULT_RANGE_DAYS - 1, "day")
      .format("YYYY-MM-DD");

    to.value = todayIso();
    result.value = undefined;
  }
});

async function submit() {
  const generated = await run({ from: from.value, to: to.value });

  if (error.value != null || generated == null) {
    return;
  }

  result.value = generated;
}

function saveFile() {
  if (result.value == null) {
    return Promise.resolve();
  }

  const { blob } = result.value;

  return download({ fetchContent: () => Promise.resolve(blob), filename: filename.value, type: "application/pdf" });
}

function print() {
  if (result.value != null) {
    printPdfBlob(result.value.blob);
  }
}

async function share() {
  if (result.value == null || statement.value == null) {
    return;
  }

  const isShared = await sharePdfBlob({
    blob: result.value.blob,
    filename: filename.value,
    title: `Statement of account for ${statement.value.customer.name}`,
  });

  if (!isShared) {
    await saveFile();
    toast.show("Sharing isn't available here, so the PDF was downloaded");
  }
}
</script>

<template>
  <UiBottomSheet v-model:open="open" title="Statement of account">
    <div v-if="statement == null" class="flex flex-col gap-4">
      <UiField v-model="from" data-qa="receivable-statement-from" label="From" type="date" />
      <UiField v-model="to" data-qa="receivable-statement-to" label="To" type="date" />
      <p v-if="error != null" class="text-sm text-red-700" data-qa="receivable-statement-error">{{ error.message }}</p>
    </div>

    <div v-else data-qa="receivable-statement-preview" class="flex flex-col gap-4">
      <div>
        <p class="text-base font-semibold text-zinc-900">{{ statement.customer.name }}</p>
        <p class="text-sm text-zinc-500">{{ formatPeriod(statement.from, statement.to) }}</p>
      </div>
      <dl class="grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt class="text-zinc-500">Opening balance</dt>
          <dd class="font-semibold text-zinc-900"><UiMoneyText :centavos="statement.openingBalance" /></dd>
        </div>
        <div>
          <dt class="text-zinc-500">Closing balance</dt>
          <dd class="font-semibold text-zinc-900"><UiMoneyText :centavos="statement.closingBalance" /></dd>
        </div>
        <div>
          <dt class="text-zinc-500">Charges</dt>
          <dd class="font-semibold text-zinc-900"><UiMoneyText :centavos="statement.totalCharges" /></dd>
        </div>
        <div>
          <dt class="text-zinc-500">Payments and credits</dt>
          <dd class="font-semibold text-zinc-900"><UiMoneyText :centavos="statement.totalCredits" /></dd>
        </div>
      </dl>
      <div class="flex flex-col gap-1.5">
        <div v-for="row in statement.aging" :key="row.bucket" class="flex items-center justify-between text-sm">
          <UiStatusPill :tone="AGING_TONE[row.bucket]">{{ AGING_LABEL[row.bucket] }}</UiStatusPill>
          <UiMoneyText :centavos="row.total" />
        </div>
      </div>
      <p class="text-sm text-zinc-500">{{ statement.entries.length }} entries in this period.</p>
    </div>

    <template #footer>
      <div class="flex flex-col gap-2">
        <p v-if="blockReason != null && statement == null" class="text-sm text-zinc-600" data-qa="receivable-statement-block-reason">{{ blockReason }}</p>
        <div v-if="statement == null" class="flex justify-end gap-2">
          <UiButton data-qa="receivable-statement-generate" size="lg" :disabled="blockReason != null" :loading="isRunning" @click="submit">Generate</UiButton>
        </div>
        <div v-else class="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
          <UiButton data-qa="receivable-statement-back" variant="ghost" size="lg" @click="result = undefined">Change dates</UiButton>
          <UiButton data-qa="receivable-statement-share" variant="secondary" size="lg" @click="share">Share</UiButton>
          <UiButton data-qa="receivable-statement-print" variant="secondary" size="lg" @click="print">Print</UiButton>
          <UiButton data-qa="receivable-statement-download" size="lg" @click="saveFile">Download PDF</UiButton>
        </div>
      </div>
    </template>
  </UiBottomSheet>
</template>
