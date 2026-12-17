import type { TReceipt, TReceiptScan } from "@wrs/contract/receipt";
import type { Ref } from "vue";

import { createReceipt, scanReceipt, updateReceipt } from "@/services/receipt";
import { getFileBlob } from "@/services/file";
import type { TReceiptAssign } from "@/types";

export function useReceiptDraft({
  open,
  receipt = ref<TReceipt>(),
  onSaved,
}: {
  open: Ref<boolean>;
  receipt?: Ref<TReceipt | undefined>;
  onSaved: (receipt: TReceipt) => void;
}) {
  const toast = useToast();
  const optionStore = useReceiptOptionStore();
  const { businessOptions, categoryOptions, tagOptions } = storeToRefs(optionStore);
  const syncStore = useSyncStore();
  const { run: runUpload, isRunning: isUploading } = useAction(syncStore.uploadFile);

  const {
    run: runScan,
    reset: resetScan,
    isRunning: isScanning,
    error: scanError,
  } = useAction(scanReceipt, { inline: ["receipt.scan_unavailable", "receipt.unreadable"] });

  const {
    run: runCreate,
    reset: resetCreate,
    isRunning: isCreating,
    error: createError,
  } = useAction(createReceipt, { inline: ["reference.not_found", "validation"], onQueued: () => (open.value = false) });

  const {
    run: runUpdate,
    reset: resetUpdate,
    isRunning: isUpdating,
    error: updateError,
  } = useAction(updateReceipt, { inline: ["reference.not_found", "validation"], onQueued: () => (open.value = false) });

  const photo = ref<File>();
  const fileId = ref<string>();
  const previewBlob = shallowRef<Blob>();
  const previewUrl = useObjectUrl(previewBlob);
  const hasScanned = ref(false);
  const merchant = ref("");
  const date = ref(todayIso());
  const total = ref<number>();
  const tax = ref<number>();
  const assign = ref<TReceiptAssign>("business");
  const businessId = ref<string | null>(null);
  const categoryId = ref<string | null>(null);
  const tagIds = ref<string[]>([]);
  const note = ref("");

  const isEditing = computed(() => receipt.value != null);
  const isRunning = computed(() => isUploading.value || isCreating.value || isUpdating.value);
  const error = computed(() => (isEditing.value ? updateError.value : createError.value));
  const hasNoBusiness = computed(() => businessOptions.value.length === 0);

  const canSubmit = computed(() => {
    const isBusinessValid = assign.value === "personal" || businessId.value != null;
    const isTaxValid = tax.value == null || (total.value != null && tax.value <= total.value);

    return fileId.value != null && merchant.value.trim() !== "" && date.value !== "" && (total.value ?? 0) > 0 && isBusinessValid && isTaxValid;
  });

  watch(open, async (isOpen) => {
    if (!isOpen) {
      receipt.value = undefined;
      previewBlob.value = undefined;

      return;
    }

    const current = receipt.value;

    resetScan();
    resetCreate();
    resetUpdate();
    photo.value = undefined;
    previewBlob.value = undefined;
    hasScanned.value = false;
    fileId.value = current?.fileId;
    merchant.value = current?.merchant ?? "";
    date.value = current?.date ?? todayIso();
    total.value = current?.total;
    tax.value = current?.tax;
    assign.value = current == null || current.businessId != null ? "business" : "personal";
    businessId.value = current?.businessId ?? null;
    categoryId.value = current?.categoryId ?? null;
    tagIds.value = current?.tags.map(({ id }) => id) ?? [];
    note.value = current?.note ?? "";

    await optionStore.load();

    if (current != null) {
      try {
        const blob = await getFileBlob(current.fileId);

        previewBlob.value = blob;
      } catch {
        previewBlob.value = undefined;
      }
    } else if (businessOptions.value.length === 0) {
      assign.value = "personal";
    }
  });

  watch(assign, (value) => {
    if (value === "personal") {
      businessId.value = null;
    }
  });

  function applyScan({ merchant: scannedMerchant, date: scannedDate, total: scannedTotal, tax: scannedTax }: TReceiptScan) {
    merchant.value = scannedMerchant ?? merchant.value;
    date.value = scannedDate ?? date.value;
    total.value = scannedTotal ?? total.value;
    tax.value = scannedTax ?? tax.value;
  }

  watch(photo, async (file) => {
    fileId.value = undefined;
    hasScanned.value = false;

    if (file == null) {
      previewBlob.value = undefined;

      return;
    }

    const compressed = await compressImage(file);

    previewBlob.value = compressed;

    const uploaded = await runUpload(compressed);

    if (uploaded == null || photo.value !== file) {
      return;
    }

    fileId.value = uploaded.id;

    if (syncStore.hasQueuedChanges || !syncStore.isConnected) {
      return;
    }

    const scan = await runScan(uploaded.id);

    if (scan != null && photo.value === file) {
      applyScan(scan);
      hasScanned.value = true;
    }
  });

  async function save() {
    if (!canSubmit.value || fileId.value == null || total.value == null) {
      return;
    }

    const body = {
      businessId: assign.value === "business" ? businessId.value : null,
      categoryId: categoryId.value,
      merchant: merchant.value.trim(),
      date: date.value,
      total: total.value,
      tax: tax.value ?? 0,
      note: note.value.trim() || null,
      tagIds: tagIds.value,
    };

    const current = receipt.value;
    const saved = current ? await runUpdate({ id: current.id, body }) : await runCreate({ ...body, fileId: fileId.value });

    if (!saved) {
      return;
    }

    onSaved(saved);
    open.value = false;
    toast.show("Receipt saved");
  }

  return {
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
  };
}
