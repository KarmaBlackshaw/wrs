import type { TReportPdfSpec } from "@/types";

export function useReportPdf() {
  const toast = useToast();
  const isBusy = ref(false);

  async function run(task: () => Promise<void>) {
    isBusy.value = true;

    try {
      await task();
    } catch {
      toast.show("Couldn't create the PDF.", "error");
    } finally {
      isBusy.value = false;
    }
  }

  function download({ spec, filename }: { spec: TReportPdfSpec; filename: string }) {
    return run(async () => {
      const doc = await buildReportPdf(spec);

      doc.save(filename);
    });
  }

  function print(spec: TReportPdfSpec) {
    return run(async () => {
      const doc = await buildReportPdf(spec);

      printPdfBlob(doc.output("blob"));
    });
  }

  return { isBusy, download, print };
}
