import { readFile } from "node:fs/promises";
import type { TFileMime } from "@wrs/contract/file";
import { describe, expect, test } from "vitest";
import { detectMime } from "../../../../domain/file/detectMime.ts";
import { HEIC_BYTES, JPEG_BYTES, PDF_BYTES, PNG_BYTES, WEBP_BYTES } from "../../support/sampleBytes.ts";
import { toFtypHead } from "../../support/toFtypHead.ts";

const encoder = new TextEncoder();
const toBytes = (text: string) => encoder.encode(text);

const toTail = ({ length, marker, at }: { length: number; marker: string; at: number }) => {
  const tail = new Uint8Array(length);

  tail.set(toBytes(marker), at);

  return tail;
};

const MIF1_MIAF_HEAD_BYTES = toFtypHead({ major: "mif1", compatible: ["miaf"] }).length;
const HEIC_BRANDS = ["heic", "heix", "heim", "heis", "hevc", "hevx", "hevm", "hevs"];

describe("detectMime plain types", () => {
  test.each<[string, Uint8Array, TFileMime]>([
    ["PNG", PNG_BYTES, "image/png"],
    ["JPEG", JPEG_BYTES, "image/jpeg"],
    ["WebP", WEBP_BYTES, "image/webp"],
    ["PDF", PDF_BYTES, "application/pdf"],
    ["HEIC", HEIC_BYTES, "image/heic"],
  ])("%s sample bytes are detected as their own type", (_name, bytes, expected) => {
    expect(detectMime(bytes)).toBe(expected);
  });

  test("each sample is detected from its own content whatever label it travels under", () => {
    expect([PNG_BYTES, JPEG_BYTES, WEBP_BYTES, PDF_BYTES, HEIC_BYTES].map(detectMime)).toEqual([
      "image/png",
      "image/jpeg",
      "image/webp",
      "application/pdf",
      "image/heic",
    ]);
  });
});

describe("detectMime fixtures", () => {
  test("phone-photo.heic fixture is image/heic and carries the sips brand list", async () => {
    const bytes = await readFile(new URL("../../../fixtures/files/phone-photo.heic", import.meta.url));

    expect(new TextDecoder("latin1").decode(bytes.subarray(4, 36))).toBe("ftypheic\0\0\0\0mif1MiPrmiafMiHBheic");
    expect(detectMime(bytes)).toBe("image/heic");
  });

  test("jfif.jpg fixture is image/jpeg", async () => {
    const bytes = await readFile(new URL("../../../fixtures/files/jfif.jpg", import.meta.url));

    expect([...bytes.subarray(0, 4)]).toEqual([0xff, 0xd8, 0xff, 0xe0]);
    expect(detectMime(bytes)).toBe("image/jpeg");
  });
});

describe("detectMime JPEG variants", () => {
  test.each([
    ["JFIF", 0xe0],
    ["Exif only", 0xe1],
    ["neither", 0xdb],
  ])("JPEG %s is image/jpeg", (_name, marker) => {
    expect(detectMime(Uint8Array.from([0xff, 0xd8, 0xff, marker, 0, 0x10]))).toBe("image/jpeg");
  });
});

describe("detectMime HEIC brand lists", () => {
  test.each<[string, string, string[]]>([
    ["iPhone heic then mif1", "heic", ["mif1", "heic"]],
    ["heic before mif1", "heic", ["heic", "mif1"]],
    ["iPhone with miaf and MiHB", "heic", ["mif1", "miaf", "MiHB", "heic"]],
    ["iPhone with MiHE and MiPr", "heic", ["mif1", "MiHE", "MiPr", "miaf", "MiHB", "heic"]],
    ["Sony heix", "heix", ["mif1", "heix", "miaf", "MiHA", "jpeg", "SHIF"]],
    ["Samsung with tmap", "heic", ["mif1", "heic", "tmap"]],
    ["major mif1 with heic", "mif1", ["mif1", "heic"]],
    ["major mif1 with miaf only", "mif1", ["miaf"]],
    ["major msf1 with hevc", "msf1", ["hevc"]],
    ["major msf1 with miaf only", "msf1", ["miaf"]],
  ])("%s is image/heic", (_name, major, compatible) => {
    expect(detectMime(toFtypHead({ major, compatible }))).toBe("image/heic");
  });

  test.each(HEIC_BRANDS)("%s behind major mif1 and miaf is image/heic", (brand) => {
    expect(detectMime(toFtypHead({ major: "mif1", compatible: ["miaf", brand] }))).toBe("image/heic");
  });
});

describe("detectMime AVIF refusal", () => {
  test.each<[string, string, string[]]>([
    ["major avif", "avif", ["mif1", "miaf"]],
    ["avif behind major mif1", "mif1", ["miaf", "avif"]],
    ["major avis", "avis", ["mif1", "miaf"]],
    ["major avio", "avio", ["mif1", "miaf"]],
    ["avif compatible beats heic major", "heic", ["avif"]],
  ])("%s is refused", (_name, major, compatible) => {
    expect(detectMime(toFtypHead({ major, compatible }))).toBeUndefined();
  });

  test("av01 inside the head refuses a mif1 and miaf file", () => {
    const tail = toBytes("xxav01xx");

    expect(detectMime(toFtypHead({ major: "mif1", compatible: ["miaf"], tail }))).toBeUndefined();
  });
});

describe("detectMime brands that never decide", () => {
  test.each(["miaf", "MiHB", "MiHE", "MiPr", "tmap"])("%s alone is refused", (major) => {
    expect(detectMime(toFtypHead({ major }))).toBeUndefined();
  });
});

describe("detectMime refused content", () => {
  test.each<[string, Uint8Array]>([
    ["HTML", toBytes("<!doctype html><html></html>")],
    ["SVG", toBytes('<svg xmlns="http://www.w3.org/2000/svg"></svg>')],
    ["GIF", toBytes("GIF89a\x01\x00\x01\x00")],
    ["ZIP", toBytes("PK\x03\x04\x14\x00\x00\x00")],
    ["Windows EXE", toBytes("MZ\x90\x00\x03\x00\x00\x00")],
    ["plain text", toBytes("hello, this is just a note")],
    ["PDF preceded by a space", toBytes(" %PDF-1.4\n")],
  ])("%s is refused", (_name, bytes) => {
    expect(detectMime(bytes)).toBeUndefined();
  });
});

describe("detectMime short heads", () => {
  test.each<[string, Uint8Array]>([
    ["empty", new Uint8Array(0)],
    ["one byte", Uint8Array.from([0xff])],
    ["seven-byte PNG signature", PNG_BYTES.subarray(0, 7)],
  ])("%s head is refused without throwing", (_name, bytes) => {
    expect(detectMime(bytes)).toBeUndefined();
  });

  test("a 15-byte ftyp head with major heic is image/heic", () => {
    expect(detectMime(toFtypHead({ major: "heic" }).subarray(0, 15))).toBe("image/heic");
  });

  test("a 12-byte ftyp head with major heic is image/heic", () => {
    expect(detectMime(toFtypHead({ major: "heic" }).subarray(0, 12))).toBe("image/heic");
  });

  test("an 11-byte ftyp head is refused", () => {
    expect(detectMime(toFtypHead({ major: "heic" }).subarray(0, 11))).toBeUndefined();
  });
});

describe("detectMime big boxes", () => {
  test.each([0, 1, 2, 15, 0xffffffff])("major heic with boxSize %i is image/heic", (boxSize) => {
    expect(detectMime(toFtypHead({ major: "heic", boxSize }))).toBe("image/heic");
  });

  test("av01 past byte 4096 of a large head is never seen", () => {
    const tail = toTail({ length: 1_000_000, marker: "av01", at: 5000 - MIF1_MIAF_HEAD_BYTES });

    expect(detectMime(toFtypHead({ major: "mif1", compatible: ["miaf"], tail }))).toBe("image/heic");
  });

  test("av01 inside the first 4096 bytes of a large head is seen", () => {
    const tail = toTail({ length: 1_000_000, marker: "av01", at: 4000 - MIF1_MIAF_HEAD_BYTES });

    expect(detectMime(toFtypHead({ major: "mif1", compatible: ["miaf"], tail }))).toBeUndefined();
  });

  test("a compatible avif brand starting at byte 4096 is past the bound", () => {
    const tail = toTail({ length: 4100, marker: "avif", at: 4096 - 16 });
    const head = toFtypHead({ major: "heic", boxSize: 0xffffffff, tail });

    expect(head.length).toBeGreaterThanOrEqual(4100);
    expect(detectMime(head)).toBe("image/heic");
  });

  test("a compatible avif brand ending at byte 4096 is inside the bound", () => {
    const tail = toTail({ length: 4100, marker: "avif", at: 4092 - 16 });
    const head = toFtypHead({ major: "heic", boxSize: 0xffffffff, tail });

    expect(detectMime(head)).toBeUndefined();
  });
});
