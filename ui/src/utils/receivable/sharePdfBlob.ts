export async function sharePdfBlob({ blob, filename, title }: { blob: Blob; filename: string; title: string }) {
  const file = new File([blob], filename, { type: "application/pdf" });

  if (typeof navigator.canShare !== "function" || !navigator.canShare({ files: [file] })) {
    return false;
  }

  try {
    await navigator.share({ files: [file], title });
  } catch (caught) {
    if (!(caught instanceof DOMException && caught.name === "AbortError")) {
      throw caught;
    }
  }

  return true;
}
