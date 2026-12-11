<script setup lang="ts">
import type { TReceipt } from "@wrs/contract/receipt";

const open = defineModel<boolean>("open", { default: false });
const receipt = defineModel<TReceipt>("receipt");

const emit = defineEmits<{ submit: [receipt: TReceipt] }>();

const {
  photo,
  previewUrl,
  isScanning,
  scanError,
  hasScanned,
  merchant,
  date,
  total,
  tax,
  assign,
  businessId,
  categoryId,
  tagIds,
  note,
  isEditing,
  isRunning,
  error,
  hasNoBusiness,
  businessOptions,
  categoryOptions,
  tagOptions,
  canSubmit,
  save,
} = useReceiptDraft({ open, receipt, onSaved: (saved) => emit("submit", saved) });
</script>

<template>
  <UiBottomSheet v-model:open="open" data-qa="receipt-sheet" :title="isEditing ? 'Edit receipt' : 'Scan receipt'">
    <div class="flex flex-col gap-4">
      <UiFileInput v-if="!isEditing" v-model="photo" data-qa="receipt-sheet-photo" label="Receipt photo" accept="image/*" />
      <img
        v-if="previewUrl"
        :src="previewUrl"
        data-qa="receipt-sheet-preview"
        class="max-h-56 w-full rounded-lg border border-zinc-200 bg-zinc-50 object-contain"
      />
      <p v-if="isScanning" data-qa="receipt-sheet-scan-status" class="text-sm text-zinc-600">Reading the receipt…</p>
      <p v-else-if="hasScanned" data-qa="receipt-sheet-scan-status" class="text-sm text-emerald-700">Read from the photo. Check the details before saving.</p>
      <p v-else-if="scanError" data-qa="receipt-sheet-scan-status" class="text-sm text-amber-700">{{ scanError.message }} Fill in the details yourself.</p>

      <UiField v-model="merchant" data-qa="receipt-sheet-merchant" label="Merchant" />
      <UiField v-model="date" data-qa="receipt-sheet-date" label="Date" type="date" />
      <div class="grid grid-cols-2 gap-3">
        <UiMoneyField v-model="total" data-qa="receipt-sheet-total" label="Total" />
        <UiMoneyField v-model="tax" data-qa="receipt-sheet-tax" label="Tax" hint="Optional" />
      </div>

      <div class="flex flex-col gap-1.5">
        <span class="text-sm font-medium text-zinc-700">Belongs to</span>
        <UiSegmentedControl v-model="assign" data-qa="receipt-sheet-assign" :options="RECEIPT_ASSIGN_OPTIONS" label="Belongs to" />
      </div>
      <UiSelect
        v-if="assign === 'business'"
        v-model="businessId"
        data-qa="receipt-sheet-business"
        label="Business"
        placeholder="Choose a business"
        :options="businessOptions"
      />
      <p v-if="assign === 'business' && hasNoBusiness" class="-mt-2 text-sm text-amber-700">
        Add a business under Receipts, Businesses first, or pick Personal.
      </p>
      <UiSelect v-model="categoryId" data-qa="receipt-sheet-category" label="Category" placeholder="Uncategorized" :options="categoryOptions" is-clearable />
      <UiCheckboxGroup v-if="tagOptions.length > 0" v-model="tagIds" legend="Tags" :options="tagOptions" />
      <UiTextarea v-model="note" data-qa="receipt-sheet-note" label="Note" hint="Optional" />
    </div>

    <template #footer>
      <div class="flex items-center justify-end gap-2">
        <p v-if="error" class="mr-auto text-sm text-red-700">{{ error.message }}</p>
        <UiButton data-qa="receipt-sheet-save" :disabled="!canSubmit" :loading="isRunning" @click="save">Save receipt</UiButton>
      </div>
    </template>
  </UiBottomSheet>
</template>
