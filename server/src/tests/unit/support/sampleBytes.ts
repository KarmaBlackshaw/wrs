import { toFtypHead } from "./toFtypHead.ts";

const FILLER_BYTES = 48;
const encoder = new TextEncoder();
const toFiller = (length: number) => new Uint8Array(length).fill(0x2a);

export const PNG_BYTES = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52, ...toFiller(FILLER_BYTES)]);

export const JPEG_BYTES = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, ...toFiller(FILLER_BYTES)]);

export const WEBP_BYTES = Uint8Array.from([...encoder.encode("RIFF"), 0x38, 0, 0, 0, ...encoder.encode("WEBPVP8 "), ...toFiller(FILLER_BYTES)]);

export const PDF_BYTES = Uint8Array.from([...encoder.encode("%PDF-1.4\n"), ...toFiller(FILLER_BYTES)]);

export const HEIC_BYTES = Uint8Array.from([...toFtypHead({ major: "heic", compatible: ["mif1", "heic"] }), ...toFiller(FILLER_BYTES)]);
