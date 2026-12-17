export function useReceiptNameList({
  noun,
  removeMessage,
  create,
  update,
  remove,
}: {
  noun: string;
  removeMessage: string;
  create: (body: { name: string; parentId?: string }) => Promise<unknown>;
  update: (args: { id: string; body: { name: string } }) => Promise<unknown>;
  remove: (id: string) => Promise<unknown>;
}) {
  const optionStore = useReceiptOptionStore();
  const { confirm } = useConfirm();
  const toast = useToast();

  const {
    run: runCreate,
    isRunning: isCreating,
    error: createError,
  } = useAction(create, { inline: ["receipt.duplicate_name", "reference.not_found", "validation"], onQueued: closeSheet });

  const {
    run: runUpdate,
    isRunning: isUpdating,
    error: updateError,
  } = useAction(update, { inline: ["receipt.duplicate_name", "validation"], onQueued: closeSheet });
  const { run: runRemove, isQueued: isRemoveQueued, error: removeError } = useAction(remove);

  const isSheetOpen = ref(false);
  const editing = ref<{ id: string; name: string }>();
  const parentId = ref<string>();

  const isRunning = computed(() => isCreating.value || isUpdating.value);
  const error = computed(() => (editing.value ? updateError.value : createError.value));
  function closeSheet() {
    isSheetOpen.value = false;
  }

  const sheetTitle = computed(() => (editing.value ? `Rename ${noun}` : `Add ${noun}`));
  const initialName = computed(() => editing.value?.name ?? "");

  function openAdd(parent?: string) {
    editing.value = undefined;
    parentId.value = parent;
    isSheetOpen.value = true;
  }

  function openEdit(row: { id: string; name: string }) {
    editing.value = row;
    isSheetOpen.value = true;
  }

  async function submit(name: string) {
    const current = editing.value;
    const saved = current ? await runUpdate({ id: current.id, body: { name } }) : await runCreate({ name, parentId: parentId.value });

    if (saved == null) {
      return;
    }

    isSheetOpen.value = false;
    toast.show("Saved");
    await optionStore.reload();
  }

  async function removeRow(row: { id: string; name: string }) {
    const isConfirmed = await confirm({ title: `Delete ${noun}?`, message: `${row.name}. ${removeMessage}` });

    if (!isConfirmed) {
      return;
    }

    await runRemove(row.id);

    if (removeError.value != null || isRemoveQueued.value) {
      return;
    }

    toast.show("Deleted");
    await optionStore.reload();
  }

  return { isSheetOpen, isRunning, error, sheetTitle, initialName, openAdd, openEdit, submit, removeRow };
}
