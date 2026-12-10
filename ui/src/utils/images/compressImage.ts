import { RECEIPT_IMAGE_MAX_SIDE, RECEIPT_IMAGE_QUALITY } from "@/constants/receipt";

export async function compressImage(file: File) {
  const bitmap = await createImageBitmap(file).catch(() => undefined);

  if (bitmap == null) {
    return file;
  }

  const scale = Math.min(1, RECEIPT_IMAGE_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");

  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);

  const context = canvas.getContext("2d");

  if (context == null) {
    bitmap.close();

    return file;
  }

  context.fillStyle = "white";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", RECEIPT_IMAGE_QUALITY));

  if (blob == null || blob.size >= file.size) {
    return file;
  }

  return new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.jpg`, { type: "image/jpeg" });
}
