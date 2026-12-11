import type { TReceiptPhoto } from "@/types";

export async function readImage(blob: Blob): Promise<TReceiptPhoto> {
  const bitmap = await createImageBitmap(blob);
  const { width, height } = bitmap;

  bitmap.close();

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

  return { dataUrl, width, height, format: blob.type === "image/png" ? "PNG" : "JPEG" };
}
