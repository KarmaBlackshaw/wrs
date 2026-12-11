import type { TReceiptListQuery } from "@wrs/contract/receipt";
import type { Ref } from "vue";

import { RECEIPT_PHOTO_BATCH_SIZE } from "@/constants/receipt";
import { getFileBlob } from "@/services/file";
import { getReceiptReport } from "@/services/receipt";
import type { TReceiptPhoto } from "@/types";

export function useReceiptReport({ open, filters }: { open: Ref<boolean>; filters: Ref<Omit<TReceiptListQuery, "page" | "pageSize" | "q">> }) {
  const toast = useToast();
  const fileDownload = useFileDownload();

  const file = ref<File>();
  const loaded = ref(0);
  const count = ref(0);

  async function readPhoto(fileId: string) {
    try {
      const blob = await getFileBlob(fileId);
      const photo = await readImage(blob);

      return photo;
    } catch {
      return undefined;
    }
  }

  async function readPhotos(fileIds: string[]) {
    const photos: Record<string, TReceiptPhoto> = {};

    for (let start = 0; start < fileIds.length; start += RECEIPT_PHOTO_BATCH_SIZE) {
      const batch = fileIds.slice(start, start + RECEIPT_PHOTO_BATCH_SIZE);

      const results = await Promise.all(batch.map(readPhoto));

      batch.forEach((fileId, index) => {
        const photo = results[index];

        if (photo != null) {
          photos[fileId] = photo;
        }
      });

      loaded.value += batch.length;
    }

    return photos;
  }

  async function build() {
    const report = await getReceiptReport(filters.value);

    loaded.value = 0;
    count.value = report.items.length;

    const photos = await readPhotos(report.items.map(({ fileId }) => fileId));
    const pdf = await buildReceiptReportPdf(report, photos);

    return new File([pdf], `receipt-report-${todayIso()}.pdf`, { type: "application/pdf" });
  }

  const { run: runBuild, isRunning: isBuilding } = useAction(build);

  const canShare = computed(() => file.value != null && typeof navigator.canShare === "function" && navigator.canShare({ files: [file.value] }));

  watch(open, async (isOpen) => {
    file.value = undefined;

    if (!isOpen) {
      return;
    }

    file.value = await runBuild();

    if (file.value == null) {
      open.value = false;
    }
  });

  async function download() {
    const pdf = file.value;

    if (pdf == null) {
      return;
    }

    await fileDownload.download({ fetchContent: () => Promise.resolve(pdf), filename: pdf.name, type: pdf.type });
  }

  async function share() {
    const pdf = file.value;

    if (pdf == null) {
      return;
    }

    try {
      await navigator.share({ files: [pdf], title: "Receipt report" });
    } catch (caught) {
      if (!(caught instanceof DOMException && caught.name === "AbortError")) {
        toast.show("Couldn't share the report. Download it instead.", "error");
      }
    }
  }

  return { file, isBuilding, loaded, count, canShare, download, share };
}
