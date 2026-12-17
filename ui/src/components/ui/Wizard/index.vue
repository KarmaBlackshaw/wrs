<script setup lang="ts">
const step = defineModel<string>("step", { required: true });

const {
  title,
  steps,
  isSaving = false,
  canContinue = true,
} = defineProps<{
  title: string;
  steps: readonly { key: string; label: string }[];
  isSaving?: boolean;
  canContinue?: boolean;
}>();

const emit = defineEmits<{
  cancel: [];
  save: [];
}>();

const slots = useSlots();
const isDesktop = useMediaQuery("(min-width: 640px)");

const currentIndex = computed(() => {
  const index = steps.findIndex((item) => item.key === step.value);

  return index === -1 ? 0 : index;
});

const isLastStep = computed(() => currentIndex.value >= steps.length - 1);
const hasAside = computed(() => Boolean(slots.aside));

function selectStep(index: number) {
  const target = steps[index];

  if (!target || index === currentIndex.value) {
    return;
  }

  if (index > currentIndex.value && !canContinue) {
    return;
  }

  step.value = target.key;
}

function advance() {
  if (!canContinue) {
    return;
  }

  const next = steps[currentIndex.value + 1];

  if (next) {
    step.value = next.key;
  }
}

onKeyStroke("Escape", () => {
  emit("cancel");
});
</script>

<template>
  <div class="flex min-h-dvh flex-col bg-zinc-50">
    <header class="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-3 border-b border-zinc-200 bg-white px-4 sm:px-6">
      <button
        type="button"
        data-qa="wizard-close"
        class="grid size-10 shrink-0 place-items-center rounded-lg text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900"
        @click="emit('cancel')"
      >
        <IconX class="size-5" />
      </button>
      <h1 data-qa="wizard-title" class="truncate text-base font-semibold text-zinc-900">{{ title }}</h1>
      <div v-if="isDesktop" class="ml-auto flex items-center gap-2">
        <UiButton variant="secondary" data-qa="wizard-cancel" @click="emit('cancel')">Cancel</UiButton>
        <UiButton v-if="!isLastStep" data-qa="wizard-continue" :disabled="!canContinue" @click="advance">Continue</UiButton>
        <UiButton v-else data-qa="wizard-save" :disabled="!canContinue" :loading="isSaving" @click="emit('save')">Save</UiButton>
      </div>
    </header>

    <main class="flex-1 px-4 py-5 sm:px-6 sm:py-6">
      <div class="mx-auto flex w-full max-w-5xl flex-col gap-5">
        <nav class="grid grid-cols-2 gap-2 sm:flex sm:gap-3 sm:overflow-x-auto">
          <button
            v-for="(item, index) in steps"
            :key="item.key"
            type="button"
            :data-qa="`wizard-step-${item.key}`"
            class="flex flex-1 items-center justify-center gap-2 rounded-lg border bg-white px-3 py-2.5 text-center text-sm leading-tight font-medium whitespace-normal transition-colors odd:last:col-span-2 sm:min-w-40 sm:flex-none sm:justify-start sm:text-left sm:leading-normal sm:whitespace-nowrap"
            :class="[
              index === currentIndex
                ? 'border-brand-600 font-semibold text-brand-700'
                : index > currentIndex && !canContinue
                  ? 'cursor-not-allowed border-zinc-200 text-zinc-400'
                  : 'border-zinc-200 text-zinc-600 hover:border-zinc-300 hover:text-zinc-900',
            ]"
            @click="selectStep(index)"
          >
            <span v-if="index < currentIndex" class="grid size-5 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-700">
              <IconCheck class="size-3.5" />
            </span>
            <span
              v-else
              class="grid size-5 shrink-0 place-items-center rounded-full text-xs font-semibold"
              :class="index === currentIndex ? 'bg-brand-700 text-white' : 'bg-zinc-100 text-zinc-600'"
            >
              {{ index + 1 }}
            </span>
            <span>{{ item.label }}</span>
          </button>
        </nav>

        <div class="grid items-start gap-4" :class="hasAside ? 'lg:grid-cols-[minmax(0,1fr)_300px]' : 'grid-cols-1'">
          <div class="min-w-0">
            <template v-for="item in steps" :key="item.key">
              <slot v-if="item.key === step" :name="item.key"></slot>
            </template>
          </div>
          <aside v-if="hasAside" class="min-w-0">
            <slot name="aside"></slot>
          </aside>
        </div>
      </div>
    </main>

    <footer
      v-if="!isDesktop"
      class="sticky bottom-0 z-10 border-t border-zinc-200 bg-white px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0_-4px_12px_-6px_rgb(0_0_0/0.08)]"
    >
      <div class="grid grid-cols-2 gap-2">
        <UiButton variant="secondary" data-qa="wizard-cancel" @click="emit('cancel')">Cancel</UiButton>
        <UiButton v-if="!isLastStep" data-qa="wizard-continue" :disabled="!canContinue" @click="advance">Continue</UiButton>
        <UiButton v-else data-qa="wizard-save" :disabled="!canContinue" :loading="isSaving" @click="emit('save')">Save</UiButton>
      </div>
    </footer>
  </div>
</template>
