import type { TFileMime } from "@wrs/contract/file";
import { HEAD_BYTES } from "../../constants/file.ts";

const FTYP_MIN_BYTES = 12;
const FIRST_COMPATIBLE_OFFSET = 16;
const BRAND_BYTES = 4;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];
const RIFF_SIGNATURE = [0x52, 0x49, 0x46, 0x46];
const WEBP_SIGNATURE = [0x57, 0x45, 0x42, 0x50];
const PDF_SIGNATURE = [0x25, 0x50, 0x44, 0x46, 0x2d];
const FTYP_SIGNATURE = [0x66, 0x74, 0x79, 0x70];

const AVIF_BRANDS = ["avif", "avis", "avio"];
const HEIC_BRANDS = ["heic", "heix", "heim", "heis", "hevc", "hevx", "hevm", "hevs"];
const HEIF_BRANDS = ["mif1", "msf1"];
const AV1_MARKER = "av01";

export const detectMime = (head: Uint8Array): TFileMime | undefined => {
  const data = head.subarray(0, HEAD_BYTES);
  const hasBytes = (signature: number[], offset: number) => signature.every((byte, index) => data[offset + index] === byte);

  if (hasBytes(PNG_SIGNATURE, 0)) {
    return "image/png";
  }

  if (hasBytes(JPEG_SIGNATURE, 0)) {
    return "image/jpeg";
  }

  if (hasBytes(RIFF_SIGNATURE, 0) && hasBytes(WEBP_SIGNATURE, 8)) {
    return "image/webp";
  }

  if (hasBytes(PDF_SIGNATURE, 0)) {
    return "application/pdf";
  }

  if (data.length < FTYP_MIN_BYTES || !hasBytes(FTYP_SIGNATURE, 4)) {
    return undefined;
  }

  const decoder = new TextDecoder("latin1");
  const boxSize = new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(0);
  const isOpenEnded = boxSize === 0 || boxSize === 1;
  const isTooSmallForBrands = boxSize < FIRST_COMPATIBLE_OFFSET && !isOpenEnded;
  const end = isOpenEnded ? data.length : isTooSmallForBrands ? FIRST_COMPATIBLE_OFFSET : Math.min(boxSize, data.length);
  const compatibleCount = Math.max(0, Math.floor((end - FIRST_COMPATIBLE_OFFSET) / BRAND_BYTES));
  const compatibleText = decoder.decode(data.subarray(FIRST_COMPATIBLE_OFFSET, FIRST_COMPATIBLE_OFFSET + compatibleCount * BRAND_BYTES));
  const compatible = Array.from({ length: compatibleCount }, (_, index) => compatibleText.slice(index * BRAND_BYTES, (index + 1) * BRAND_BYTES));
  const brands = [decoder.decode(data.subarray(8, FTYP_MIN_BYTES)), ...compatible];

  if (brands.some((brand) => AVIF_BRANDS.includes(brand))) {
    return undefined;
  }

  if (brands.some((brand) => HEIC_BRANDS.includes(brand))) {
    return "image/heic";
  }

  if (brands.some((brand) => HEIF_BRANDS.includes(brand)) && !decoder.decode(data).includes(AV1_MARKER)) {
    return "image/heic";
  }

  return undefined;
};
