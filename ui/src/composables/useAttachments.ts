import type { TAttachment, TAttachmentTarget } from "@wrs/contract/attachment";

import { createAttachment, deleteAttachment, listAttachments } from "@/services/attachment";

export function useAttachments(target: () => TAttachmentTarget) {
  const toast = useToast();
  const { confirm } = useConfirm();
  const syncStore = useSyncStore();

  const { data, isLoading, error, reload } = useResource((signal) => listAttachments(target(), signal), {
    watch: [() => target().recordType, () => target().recordId],
  });

  const { run: runAttach, isRunning: isAttaching, error: attachError } = useAction(attachFile);
  const { run: runDelete, isRunning: isRemoving, error: deleteError } = useAction(deleteAttachment);

  const items = computed(() => data.value?.items ?? []);
  const canAdd = computed(() => data.value?.canAdd ?? false);

  async function attachFile(file: File) {
    const uploaded = await syncStore.uploadFile(file);

    return createAttachment({ ...target(), fileId: uploaded.id });
  }

  async function addFiles(files: File[]) {
    for (const file of files) {
      await runAttach(file);

      if (attachError.value != null) {
        break;
      }
    }

    await reload();
  }

  async function remove(attachment: TAttachment) {
    const isConfirmed = await confirm({ title: "Remove attachment?", message: attachment.originalName, confirmLabel: "Remove", variant: "danger" });

    if (!isConfirmed) {
      return;
    }

    await runDelete(attachment.id);

    if (deleteError.value != null) {
      return;
    }

    toast.show("Attachment removed");
    await reload();
  }

  return { items, canAdd, isLoading, error, reload, isAttaching, isRemoving, addFiles, remove };
}
