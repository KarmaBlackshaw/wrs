<script setup lang="ts">
const date = defineModel<string>("date", { required: true });

const { max, isDisabled, isBusy } = defineProps<{
  max: string;
  isDisabled: boolean;
  isBusy: boolean;
}>();

const emit = defineEmits<{
  download: [];
  print: [];
}>();
</script>

<template>
  <div class="flex flex-wrap items-end gap-3">
    <UiField v-model="date" data-qa="report-day-toolbar-date" class="sm:w-48" label="Day" type="date" :max="max" />
    <div class="flex flex-wrap items-center gap-2">
      <UiButton variant="secondary" data-qa="report-day-toolbar-download" :disabled="isDisabled" :loading="isBusy" @click="emit('download')"
        >Download PDF</UiButton
      >
      <UiButton variant="secondary" data-qa="report-day-toolbar-print" :disabled="isDisabled || isBusy" @click="emit('print')">Print</UiButton>
    </div>
  </div>
</template>
