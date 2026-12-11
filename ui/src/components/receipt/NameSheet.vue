<script setup lang="ts">
const open = defineModel<boolean>("open", { default: false });

const { title, label, initialName, isRunning, error } = defineProps<{
  title: string;
  label: string;
  initialName: string;
  isRunning: boolean;
  error?: string;
}>();

const emit = defineEmits<{ submit: [name: string] }>();

const name = ref("");

const canSubmit = computed(() => name.value.trim() !== "");

watch(open, (isOpen) => {
  if (isOpen) {
    name.value = initialName;
  }
});

function submit() {
  if (canSubmit.value) {
    emit("submit", name.value.trim());
  }
}
</script>

<template>
  <UiBottomSheet v-model:open="open" data-qa="receipt-name-sheet" :title="title">
    <form class="flex flex-col gap-4" @submit.prevent="submit">
      <UiField v-model="name" data-qa="receipt-name-sheet-name" :label="label" :error="error" />
    </form>

    <template #footer>
      <div class="flex items-center justify-end gap-2">
        <UiButton data-qa="receipt-name-sheet-save" :disabled="!canSubmit" :loading="isRunning" @click="submit">Save</UiButton>
      </div>
    </template>
  </UiBottomSheet>
</template>
