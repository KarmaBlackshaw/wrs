<script setup lang="ts">
const open = defineModel<boolean>("open", { default: false });

const { title } = defineProps<{
  title?: string;
}>();

const slots = useSlots();

const bodyClass = computed(() => (slots.footer ? "" : "pb-[calc(1rem_+_env(safe-area-inset-bottom))] md:pb-4"));

const titleId = useId();

const dialogRef = useTemplateRef<HTMLDialogElement>("dialog");

function syncDialog() {
  const dialog = dialogRef.value;

  if (!dialog) {
    return;
  }

  if (open.value && !dialog.open) {
    dialog.showModal();
  } else if (!open.value && dialog.open) {
    dialog.close();
  }
}

watch(open, syncDialog);
onMounted(syncDialog);

function onClose() {
  open.value = false;
}

function onBackdropClick(event: MouseEvent) {
  if (event.target === dialogRef.value) {
    open.value = false;
  }
}
</script>

<template>
  <dialog
    ref="dialog"
    :aria-labelledby="title ? titleId : undefined"
    class="fixed inset-x-0 top-auto bottom-0 m-0 max-h-[85dvh] w-full max-w-full rounded-t-xl bg-white p-0 shadow-xl backdrop:bg-zinc-950/40 md:inset-0 md:top-1/2 md:bottom-auto md:left-1/2 md:max-w-lg md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-xl"
    @close="onClose"
    @click="onBackdropClick"
  >
    <div class="flex max-h-[85dvh] flex-col">
      <header v-if="title" class="flex items-center justify-between border-b border-zinc-200 py-3 pr-2 pl-5">
        <h2 :id="titleId" data-qa="bottom-sheet-title" class="text-base font-semibold text-zinc-900">{{ title }}</h2>
        <button
          type="button"
          aria-label="Close"
          data-qa="bottom-sheet-close"
          class="flex size-10 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-2 focus-visible:outline-brand-600"
          @click="open = false"
        >
          <IconX class="size-5" />
        </button>
      </header>
      <div data-qa="bottom-sheet-body" class="flex-1 overflow-y-auto px-5 py-4" :class="bodyClass">
        <slot></slot>
      </div>
      <footer
        v-if="$slots.footer"
        data-qa="bottom-sheet-footer"
        class="border-t border-zinc-200 bg-zinc-50 px-5 pt-3 pb-[calc(0.75rem_+_env(safe-area-inset-bottom))] md:pb-3"
      >
        <slot name="footer"></slot>
      </footer>
    </div>
  </dialog>
</template>
