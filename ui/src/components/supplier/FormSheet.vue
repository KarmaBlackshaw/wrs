<script setup lang="ts">
import type { TSupplier } from "@wrs/contract/supplier";

import { createSupplier, updateSupplier } from "@/services/supplier";

const open = defineModel<boolean>("open", { default: false });

const { supplier } = defineProps<{
  supplier?: TSupplier;
}>();

const emit = defineEmits<{
  submit: [supplier: TSupplier];
}>();

const toast = useToast();
const { run: create, isRunning: isCreating, error: createError } = useAction(createSupplier, { inline: ["validation"], onQueued: () => (open.value = false) });
const { run: update, isRunning: isUpdating, error: updateError } = useAction(updateSupplier, { inline: ["validation"], onQueued: () => (open.value = false) });

const name = ref("");
const contactName = ref("");
const phone = ref("");
const email = ref("");
const terms = ref("");
const isActive = ref(true);

const isEdit = computed(() => supplier != null);
const isRunning = computed(() => isCreating.value || isUpdating.value);
const error = computed(() => (isEdit.value ? updateError.value : createError.value));
const blockReason = computed(() => (name.value.trim().length === 0 ? "Enter a supplier name." : undefined));

watch(open, (isOpen) => {
  if (!isOpen) {
    return;
  }

  name.value = supplier?.name ?? "";
  contactName.value = supplier?.contactName ?? "";
  phone.value = supplier?.phone ?? "";
  email.value = supplier?.email ?? "";
  terms.value = supplier?.terms ?? "";
  isActive.value = supplier?.active ?? true;
});

function orNull(value: string) {
  const trimmed = value.trim();

  return trimmed.length > 0 ? trimmed : null;
}

async function submit() {
  const body = {
    name: name.value.trim(),
    contactName: orNull(contactName.value),
    phone: orNull(phone.value),
    email: orNull(email.value),
    terms: orNull(terms.value),
    active: isActive.value,
  };

  const saved = supplier != null ? await update({ id: supplier.id, body }) : await create(body);

  if (error.value != null || saved == null) {
    return;
  }

  emit("submit", saved);
  open.value = false;
  toast.show("Saved");
}
</script>

<template>
  <UiBottomSheet v-model:open="open" :title="isEdit ? 'Edit supplier' : 'Add supplier'">
    <div class="flex flex-col gap-4">
      <UiField v-model="name" label="Name" data-qa="supplier-form-name" />
      <UiField v-model="contactName" label="Contact person" data-qa="supplier-form-contact-name" />
      <UiField v-model="phone" label="Phone" type="tel" data-qa="supplier-form-phone" />
      <UiField v-model="email" label="Email" type="email" data-qa="supplier-form-email" />
      <UiField v-model="terms" label="Terms" hint="e.g. Net 30, cash on delivery" data-qa="supplier-form-terms" />
      <UiCheckbox v-if="isEdit" v-model="isActive" label="Active" data-qa="supplier-form-active" />
    </div>

    <template #footer>
      <div class="flex flex-col gap-2">
        <p v-if="blockReason != null" class="text-sm text-zinc-600" data-qa="supplier-form-block-reason">{{ blockReason }}</p>
        <p v-if="error != null" class="text-sm text-red-700" data-qa="supplier-form-error">{{ error.message }}</p>
        <div class="flex justify-end gap-2">
          <UiButton size="lg" :disabled="blockReason != null" :loading="isRunning" data-qa="supplier-form-submit" @click="submit">Save supplier</UiButton>
        </div>
      </div>
    </template>
  </UiBottomSheet>
</template>
