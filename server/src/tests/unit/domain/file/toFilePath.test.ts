import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { TEMP_DIR } from "../../../../constants/file.ts";
import { toFilePath } from "../../../../domain/file/toFilePath.ts";

const ID = "3f2b8c1e-5a4d-4e6f-9b7a-0c1d2e3f4a5b";

describe("toFilePath", () => {
  test("builds <dir>/<first two chars>/<id> for a lowercase uuid", () => {
    expect(toFilePath("files", ID)).toBe(join("files", "3f", ID));
  });

  test.each([
    "..",
    "../../x",
    "..%2f..%2fx",
    "%2e%2e",
    "..\\x",
    "..%5cx",
    "%00",
    "C:%5cx",
    "CON",
    "nul",
    `${ID}.exe`,
    `${ID}:stream`,
    `${ID}.`,
    `${ID} `,
    ID.toUpperCase(),
    "a".repeat(200),
    "",
  ])("throws for the hostile id %j", (id) => {
    expect(() => toFilePath("files", id)).toThrow("The file id is not a lowercase uuid.");
  });

  test("a lowercase uuid never lands in the tmp folder", () => {
    expect(toFilePath("files", ID).split(/[\\/]/)).not.toContain(TEMP_DIR);
    expect(ID.slice(0, 2)).toMatch(/^[0-9a-f]{2}$/);
  });
});
